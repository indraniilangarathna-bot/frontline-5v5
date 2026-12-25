const WebSocket = require("ws");
const PORT = process.env.PORT || 8080;
const wss = new WebSocket.Server({ port: PORT, host: "0.0.0.0" });
const rooms = new Map();
let nextId = 1;

function send(ws, data) {
  if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(data));
}
function broadcast(room) {
  const r = rooms.get(room);
  if (!r) return;
  const players = [...r.players.values()].map(p => ({
    id: p.id, name: p.name, team: p.team, x: p.x, z: p.z
  }));
  const state = { type: "state", players, score: r.score, beacon: r.beacon };
  for (const p of r.players.values()) send(p.ws, state);
}
wss.on("connection", ws => {
  let player = null;
  ws.on("message", raw => {
    let m;
    try { m = JSON.parse(raw.toString()); } catch { return; }

    if (m.type === "join" && !player) {
      const room = String(m.room || "JUNGLE").slice(0, 20).toUpperCase();
      if (!rooms.has(room)) rooms.set(room, {
        players: new Map(), score: { RED: 0, BLUE: 0 }, beacon: { x: 0, z: 0 }
      });
      const r = rooms.get(room);
      if (r.players.size >= 10) {
        send(ws, { type: "notice", message: "Room full (10/10)" });
        return;
      }
      const red = [...r.players.values()].filter(p => p.team === "RED").length;
      const blue = [...r.players.values()].filter(p => p.team === "BLUE").length;
      const team = red <= blue ? "RED" : "BLUE";
      player = {
        id: String(nextId++), name: String(m.name || "Player").slice(0, 16),
        team, x: team === "RED" ? -18 : 18, z: 0, ws, room
      };
      r.players.set(player.id, player);
      send(ws, { type: "welcome", id: player.id, team, x: player.x, z: player.z, room });
      broadcast(room);
      return;
    }

    if (!player) return;
    if (m.type === "move") {
      player.x = Math.max(-48, Math.min(48, Number(m.x) || 0));
      player.z = Math.max(-48, Math.min(48, Number(m.z) || 0));
      broadcast(player.room);
    }
    if (m.type === "tag") {
      const r = rooms.get(player.room);
      for (const p of r.players.values()) {
        if (p.team !== player.team && Math.hypot(p.x - player.x, p.z - player.z) < 3.5) {
          p.x = p.team === "RED" ? -18 : 18;
          p.z = 0;
          send(p.ws, { type: "notice", message: "Tagged! Back to your base." });
        }
      }
      broadcast(player.room);
    }
  });

  ws.on("close", () => {
    if (!player) return;
    const r = rooms.get(player.room);
    if (r) {
      r.players.delete(player.id);
      broadcast(player.room);
      if (r.players.size === 0) rooms.delete(player.room);
    }
  });
});
console.log(`Frontline 5v5 WebSocket server listening on port ${PORT}`);
