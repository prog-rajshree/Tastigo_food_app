// Thin fetch wrapper for the Tastigo API. Same-origin, so the httpOnly auth cookie is sent automatically.
const Api = (() => {
  async function request(method, path, body) {
    let res;
    try {
      res = await fetch(`/api${path}`, {
        method,
        credentials: "same-origin",
        headers: body !== undefined ? { "Content-Type": "application/json" } : {},
        body: body !== undefined ? JSON.stringify(body) : undefined
      });
    } catch {
      const err = new Error("Can't reach the Tastigo server. Is it running?");
      err.network = true;
      throw err;
    }

    let data = null;
    try { data = await res.json(); } catch { /* empty body */ }

    if (!res.ok) {
      const first = data && data.details && data.details[0];
      const err = new Error(first ? first.message : (data && data.error) || `Request failed (${res.status})`);
      err.status = res.status;
      err.code = data && data.code;
      throw err;
    }
    return data;
  }

  return {
    get: (p) => request("GET", p),
    post: (p, b) => request("POST", p, b === undefined ? {} : b),
    put: (p, b) => request("PUT", p, b),
    patch: (p, b) => request("PATCH", p, b)
  };
})();
