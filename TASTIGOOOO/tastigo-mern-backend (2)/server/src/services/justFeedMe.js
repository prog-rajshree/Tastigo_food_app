const crypto = require('crypto');
const Food = require('../models/Food');
const Restaurant = require('../models/Restaurant');
const JfmSession = require('../models/JfmSession');
const { AppError } = require('../middleware/errors');
const { pickDishWithLLM } = require('./llm');

const TOP_KITCHEN_RATING = 4.5;
const MAX_CANDIDATES = 12;

/**
 * Hard constraints (budget, diet, availability, "not already shown") are applied
 * in the database. The LLM only ever chooses among dishes that already satisfy
 * them, so it cannot recommend something over budget or the wrong diet.
 */
async function getCandidates({ input, excludeIds }) {
  const q = { isAvailable: true, price: { $lte: input.budget }, id: { $nin: excludeIds } };
  if (input.diet !== 'any') q.diet = input.diet;

  const foods = await Food.find(q).sort({ rating: -1, price: 1 }).lean();
  if (!foods.length) return [];

  // "Top-rated kitchen" rule: prefer dishes from kitchens rated >= 4.5, relax if too few.
  const kitchens = await Restaurant.find({ rating: { $gte: TOP_KITCHEN_RATING } }).select('id').lean();
  const topIds = new Set(kitchens.map((k) => k.id));
  const top = foods.filter((f) => topIds.has(f.restaurantId));
  return (top.length >= 3 ? top : foods).slice(0, MAX_CANDIDATES);
}

// Deterministic fallback used when the LLM is unconfigured, slow, or returns junk.
function ruleBasedPick(candidates, input) {
  const mood = (input.mood || '').toLowerCase();
  const note = `${mood} ${(input.note || '').toLowerCase()}`;
  const wantsMild = /(less|not|no|mild|low)\s+spic|mild/.test(note);
  const wantsProtein = /protein/.test(note);
  const tired = /tired|exhaust|lazy|comfort|sad|low/.test(note);

  const score = (f) => {
    let s = f.rating * 10;
    if (f.moods.includes(mood)) s += 8;
    if (wantsProtein && f.tags.some((t) => /protein/i.test(t))) s += 8;
    if (wantsMild && f.moods.includes('spicy')) s -= 10;
    if (tired && f.moods.includes('comfort')) s += 5;
    if (/quick|hurry/.test(note) && f.moods.includes('quick')) s += 5;
    return s;
  };
  const best = [...candidates].sort((a, b) => score(b) - score(a))[0];
  return { id: best.id, reason: `A well-rated pick from ${best.restaurant} that fits your budget.` };
}

async function choose(candidates, input) {
  try {
    const r = await pickDishWithLLM({ candidates, input });
    return { ...r, source: 'llm' };
  } catch (err) {
    if (err.message !== 'LLM not configured') console.warn('[jfm] LLM failed, using fallback:', err.message);
    return { ...ruleBasedPick(candidates, input), source: 'fallback' };
  }
}

async function start({ input, userId }) {
  const candidates = await getCandidates({ input, excludeIds: [] });
  if (!candidates.length) {
    throw new AppError(404, 'No dishes match that budget and diet. Try raising your budget a little.', 'NO_MATCH');
  }
  const pick = await choose(candidates, input);
  const session = await JfmSession.create({
    token: crypto.randomBytes(16).toString('hex'),
    user: userId || null,
    input,
    shown: [pick.id]
  });
  return present(session, candidates.find((f) => f.id === pick.id), pick);
}

async function swap({ token }) {
  const session = await JfmSession.findOne({ token });
  if (!session) throw new AppError(404, 'This suggestion has expired. Start again.', 'SESSION_NOT_FOUND');
  if (session.swapUsed) throw new AppError(409, 'You have already used your one swap.', 'SWAP_USED');

  const input = session.toObject().input;
  const candidates = await getCandidates({ input, excludeIds: session.shown });
  if (!candidates.length) throw new AppError(404, 'No other dishes match - keep this one!', 'NO_MORE');

  const pick = await choose(candidates, input);

  // Atomic guard: only flips swapUsed if nobody else did first (double-click / two tabs).
  const updated = await JfmSession.findOneAndUpdate(
    { _id: session._id, swapUsed: false },
    { $set: { swapUsed: true }, $push: { shown: pick.id } },
    { new: true }
  );
  if (!updated) throw new AppError(409, 'You have already used your one swap.', 'SWAP_USED');
  return present(updated, candidates.find((f) => f.id === pick.id), pick);
}

function present(session, food, pick) {
  return {
    sessionId: session.token,
    swapAvailable: !session.swapUsed,
    source: pick.source, // 'llm' | 'fallback' - shown to the UI for transparency
    reason: pick.reason,
    dish: {
      id: food.id, name: food.name, restaurant: food.restaurant, price: food.price, rating: food.rating,
      time: food.time, diet: food.diet, img: food.img, desc: food.desc, tags: food.tags
    }
  };
}

module.exports = { start, swap, ruleBasedPick };
