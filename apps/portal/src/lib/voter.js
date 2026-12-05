// One random ID per browser for the audience vote. The server stores only a
// hash of it, so a browser can vote once. Clearing site data gives a new ID.
const KEY = 'vortex:voter-id';

export const getVoterId = () => {
  try {
    let id = localStorage.getItem(KEY);
    if (!id) {
      id = crypto.randomUUID();
      localStorage.setItem(KEY, id);
    }
    return id;
  } catch {
    return null; // storage blocked: this browser cannot vote
  }
};
