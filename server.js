const http = require('http');
const fs = require('fs');
const path = require('path');
const WebSocket = require('ws');

const MessageCodec = require('./shared/messageCodec.js');
const GameRoom = require('./server/gameRoom.js');
const WeatherSystem = require('./shared/weather.js');

const PORT = process.env.PORT || 8080;

const MIME_TYPES = {
  '.html': 'text/html',
  '.js': 'application/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml'
};

const server = http.createServer((req, res) => {
  let filePath = '.' + req.url;
  if (filePath === './') {
    filePath = './public/index.html';
  }

  if (filePath.startsWith('./shared/')) {
    const extname = String(path.extname(filePath)).toLowerCase();
    const contentType = MIME_TYPES[extname] || 'application/octet-stream';

    fs.readFile(filePath, (error, content) => {
      if (error) {
        res.writeHead(404);
        res.end('File not found');
      } else {
        res.writeHead(200, { 'Content-Type': contentType });
        res.end(content, 'utf-8');
      }
    });
    return;
  }

  if (!filePath.startsWith('./public/')) {
    filePath = './public' + req.url;
    if (filePath === './public/') {
      filePath = './public/index.html';
    }
  }

  const extname = String(path.extname(filePath)).toLowerCase();
  const contentType = MIME_TYPES[extname] || 'application/octet-stream';

  fs.readFile(filePath, (error, content) => {
    if (error) {
      if (error.code === 'ENOENT') {
        res.writeHead(404);
        res.end('Not Found');
      } else {
        res.writeHead(500);
        res.end('Server Error: ' + error.code);
      }
    } else {
      res.writeHead(200, { 'Content-Type': contentType });
      res.end(content, 'utf-8');
    }
  });
});

const wss = new WebSocket.Server({ server });

const rooms = new Map();
const clientToRoom = new Map();
const clientIdToWs = new Map();

let _clientIdCounter = 0;

function nextClientId() {
  _clientIdCounter++;
  return `client_${_clientIdCounter}`;
}

function broadcastToRoom(roomId, message, excludeClientId) {
  const room = rooms.get(roomId);
  if (!room) return;

  for (const playerId of Object.keys(room.players)) {
    if (excludeClientId && playerId === excludeClientId) continue;
    const ws = clientIdToWs.get(playerId);
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(message);
    }
  }
}

function sendToClient(clientId, message) {
  const ws = clientIdToWs.get(clientId);
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(message);
  }
}

function handleJoinRoom(ws, clientId, payload) {
  let room = null;
  let isHost = false;

  const playerName = payload.playerName || `玩家${clientId.slice(-4)}`;

  if (payload.roomId && rooms.has(payload.roomId)) {
    room = rooms.get(payload.roomId);
    const result = GameRoom.addPlayerToRoom(room, clientId, playerName);
    if (!result.success) {
      ws.send(MessageCodec.buildServerError('ROOM_FULL', result.reason));
      return;
    }
  } else {
    room = GameRoom.createGameRoom(clientId, playerName);
    rooms.set(room.id, room);
    isHost = true;
  }

  clientToRoom.set(clientId, room.id);

  if (Object.keys(room.players).length >= 2 && !room.gameStarted) {
    room.gameStarted = true;
    broadcastToRoom(room.id, MessageCodec.buildServerGameStart(
      GameRoom.getRoomStateForClient(room, Object.keys(room.players)[0])
    ));
  } else {
    ws.send(MessageCodec.buildServerRoomState(
      GameRoom.getRoomStateForClient(room, clientId)
    ));
  }

  broadcastToRoom(room.id, MessageCodec.buildServerChat('系统', `${playerName} 加入了房间`), clientId);
}

function handleLeaveRoom(clientId) {
  const roomId = clientToRoom.get(clientId);
  if (!roomId) return;

  const room = rooms.get(roomId);
  if (!room) return;

  const player = room.players[clientId];
  const playerName = player ? player.name : '某玩家';

  GameRoom.removePlayerFromRoom(room, clientId);
  clientToRoom.delete(clientId);

  if (Object.keys(room.players).length === 0) {
    rooms.delete(roomId);
  } else {
    broadcastToRoom(roomId, MessageCodec.buildServerChat('系统', `${playerName} 离开了房间`));
    broadcastToRoom(roomId, MessageCodec.buildServerRoomState(
      GameRoom.getRoomStateForClient(room, Object.keys(room.players)[0])
    ));
  }
}

function handleSelectUnit(clientId, payload, msgId) {
  const roomId = clientToRoom.get(clientId);
  if (!roomId) return;

  const room = rooms.get(roomId);
  if (!room) return;

  const result = GameRoom.handleSelectUnit(room, clientId, payload.unitId, msgId);
  if (!result.success) {
    sendToClient(clientId, MessageCodec.buildServerError('INVALID_ACTION', result.error));
    return;
  }

  broadcastToRoom(roomId, MessageCodec.buildServerUnitSelected(result.unitId, clientId));
}

function handleDeselectUnit(clientId, msgId) {
  const roomId = clientToRoom.get(clientId);
  if (!roomId) return;

  const room = rooms.get(roomId);
  if (!room) return;

  const result = GameRoom.handleDeselectUnit(room, clientId, msgId);
  if (result.success && result.unitId) {
    broadcastToRoom(roomId, MessageCodec.buildServerUnitDeselected(result.unitId));
  }
}

function handleMoveUnit(clientId, payload, msgId) {
  const roomId = clientToRoom.get(clientId);
  if (!roomId) return;

  const room = rooms.get(roomId);
  if (!room) return;

  const result = GameRoom.handleMoveUnit(room, clientId, payload.unitId, payload.path, msgId);
  if (!result.success) {
    sendToClient(clientId, MessageCodec.buildServerError('INVALID_MOVE', result.error));
    return;
  }

  broadcastToRoom(roomId, MessageCodec.buildServerUnitMoved(
    result.unitId, result.path, result.finalX, result.finalY
  ));

  broadcastToRoom(roomId, MessageCodec.buildServerPhaseChange(room.turnState.phase));
}

function handleAttack(clientId, payload, msgId) {
  const roomId = clientToRoom.get(clientId);
  if (!roomId) return;

  const room = rooms.get(roomId);
  if (!room) return;

  const result = GameRoom.handleAttack(room, clientId, payload.attackerId, payload.targetId, msgId);
  if (!result.success) {
    sendToClient(clientId, MessageCodec.buildServerError('INVALID_ATTACK', result.error));
    return;
  }

  broadcastToRoom(roomId, MessageCodec.buildServerCombatResult(
    result.attacker,
    result.defender,
    result.rounds,
    result.attackerDied,
    result.defenderDied
  ));

  if (result.attackerDied) {
    broadcastToRoom(roomId, MessageCodec.buildServerUnitDied(result.attacker.id));
  }
  if (result.defenderDied) {
    broadcastToRoom(roomId, MessageCodec.buildServerUnitDied(result.defender.id));
  }

  if (result.gameOver) {
    broadcastToRoom(roomId, MessageCodec.buildServerGameOver(result.gameOver.winner));
  }
}

function handleHeal(clientId, payload, msgId) {
  const roomId = clientToRoom.get(clientId);
  if (!roomId) return;

  const room = rooms.get(roomId);
  if (!room) return;

  const result = GameRoom.handleHeal(room, clientId, payload.healerId, payload.targetId, msgId);
  if (!result.success) {
    sendToClient(clientId, MessageCodec.buildServerError('INVALID_HEAL', result.error));
    return;
  }

  broadcastToRoom(roomId, MessageCodec.buildServerHealResult(
    result.healerId,
    result.targetId,
    result.healAmount,
    result.targetHpAfter
  ));
}

function handleWait(clientId, payload, msgId) {
  const roomId = clientToRoom.get(clientId);
  if (!roomId) return;

  const room = rooms.get(roomId);
  if (!room) return;

  const result = GameRoom.handleWait(room, clientId, payload.unitId, msgId);
  if (!result.success) {
    sendToClient(clientId, MessageCodec.buildServerError('INVALID_ACTION', result.error));
    return;
  }

  broadcastToRoom(roomId, MessageCodec.buildServerUnitWaited(result.unitId));
}

function handleEndTurn(clientId, msgId) {
  const roomId = clientToRoom.get(clientId);
  if (!roomId) return;

  const room = rooms.get(roomId);
  if (!room) return;

  const result = GameRoom.handleEndTurn(room, clientId, msgId);
  if (!result.success) {
    sendToClient(clientId, MessageCodec.buildServerError('INVALID_ACTION', result.error));
    return;
  }

  broadcastToRoom(roomId, MessageCodec.buildServerTurnChange(
    result.turnNumber,
    result.team
  ));
  broadcastToRoom(roomId, MessageCodec.buildServerPhaseChange(result.phase));

  if (result.team === 'enemy') {
    setTimeout(() => {
      runEnemyTurn(room);
    }, 1000);
  }
}

function runEnemyTurn(room) {
  if (!room || !rooms.has(room.id)) return;

  const actions = GameRoom.handleStartEnemyTurnAI(room);

  let delay = 0;
  for (const action of actions) {
    setTimeout(() => {
      if (!rooms.has(room.id)) return;

      if (action.type === 'move' && action.unit) {
        broadcastToRoom(room.id, MessageCodec.buildServerUnitMoved(
          action.unit.id, action.path, action.unit.x, action.unit.y
        ));
      } else if (action.type === 'move_and_attack' && action.unit && action.target) {
        broadcastToRoom(room.id, MessageCodec.buildServerUnitMoved(
          action.unit.id, action.path, action.unit.x, action.unit.y
        ));

        setTimeout(() => {
          if (!rooms.has(room.id)) return;
          broadcastToRoom(room.id, MessageCodec.buildServerCombatResult(
            action.unit,
            action.target,
            action.combat.rounds,
            !action.unit.isAlive,
            !action.target.isAlive
          ));

          if (!action.unit.isAlive) {
            broadcastToRoom(room.id, MessageCodec.buildServerUnitDied(action.unit.id));
          }
          if (!action.target.isAlive) {
            broadcastToRoom(room.id, MessageCodec.buildServerUnitDied(action.target.id));
          }
        }, 500);
      }
    }, delay);

    delay += 1200;
  }

  setTimeout(() => {
    if (!rooms.has(room.id)) return;

    const oldWeather = room.turnState.weather;
    const result = GameRoom.finishEnemyTurn(room);
    const newWeather = room.turnState.weather;

    if (result.gameOver) {
      broadcastToRoom(room.id, MessageCodec.buildServerGameOver(result.winner));
      return;
    }

    if (oldWeather !== newWeather) {
      const weatherInfo = WeatherSystem.getWeatherById(newWeather);
      broadcastToRoom(room.id, MessageCodec.buildServerWeatherChange(
        newWeather,
        weatherInfo.name,
        weatherInfo.description,
        room.turnState.turnNumber
      ));
    }

    broadcastToRoom(room.id, MessageCodec.buildServerTurnChange(
      result.turnNumber,
      result.team
    ));
    broadcastToRoom(room.id, MessageCodec.buildServerPhaseChange(room.turnState.phase));
  }, delay + 800);
}

function handleChat(clientId, payload) {
  const roomId = clientToRoom.get(clientId);
  if (!roomId) return;

  const room = rooms.get(roomId);
  if (!room) return;

  const player = room.players[clientId];
  const playerName = player ? player.name : '匿名';

  broadcastToRoom(roomId, MessageCodec.buildServerChat(playerName, payload.text || ''));
}

function handleMessage(ws, clientId, rawMessage) {
  const msg = MessageCodec.decode(rawMessage);
  if (msg.error) {
    ws.send(MessageCodec.buildServerError('BAD_MESSAGE', msg.error));
    return;
  }

  switch (msg.type) {
    case MessageCodec.MSG_TYPE.CLIENT_JOIN_ROOM:
      handleJoinRoom(ws, clientId, msg.payload);
      break;

    case MessageCodec.MSG_TYPE.CLIENT_LEAVE_ROOM:
      handleLeaveRoom(clientId);
      break;

    case MessageCodec.MSG_TYPE.CLIENT_SELECT_UNIT:
      handleSelectUnit(clientId, msg.payload, msg.id);
      break;

    case MessageCodec.MSG_TYPE.CLIENT_DESELECT_UNIT:
      handleDeselectUnit(clientId, msg.id);
      break;

    case MessageCodec.MSG_TYPE.CLIENT_MOVE_UNIT:
      handleMoveUnit(clientId, msg.payload, msg.id);
      break;

    case MessageCodec.MSG_TYPE.CLIENT_ATTACK:
      handleAttack(clientId, msg.payload, msg.id);
      break;

    case MessageCodec.MSG_TYPE.CLIENT_HEAL:
      handleHeal(clientId, msg.payload, msg.id);
      break;

    case MessageCodec.MSG_TYPE.CLIENT_WAIT:
      handleWait(clientId, msg.payload, msg.id);
      break;

    case MessageCodec.MSG_TYPE.CLIENT_END_TURN:
      handleEndTurn(clientId, msg.id);
      break;

    case MessageCodec.MSG_TYPE.CLIENT_CHAT:
      handleChat(clientId, msg.payload);
      break;

    case MessageCodec.MSG_TYPE.CLIENT_PONG:
      break;

    default:
      ws.send(MessageCodec.buildServerError('UNKNOWN_MSG_TYPE', `Unknown message type: ${msg.type}`));
  }
}

wss.on('connection', (ws) => {
  const clientId = nextClientId();
  clientIdToWs.set(clientId, ws);

  console.log(`Client connected: ${clientId}`);

  ws.on('message', (message) => {
    try {
      handleMessage(ws, clientId, message.toString());
    } catch (err) {
      console.error('Error handling message:', err);
      ws.send(MessageCodec.buildServerError('INTERNAL_ERROR', 'Internal server error'));
    }
  });

  ws.on('close', () => {
    console.log(`Client disconnected: ${clientId}`);
    handleLeaveRoom(clientId);
    clientIdToWs.delete(clientId);
  });

  ws.on('error', (err) => {
    console.error(`WebSocket error for client ${clientId}:`, err.message);
  });
});

server.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
  console.log(`WebSocket server ready`);
});
