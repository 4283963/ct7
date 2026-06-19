(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.MessageCodec = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {

  const MSG_TYPE = {
    CLIENT_JOIN_ROOM: 'client_join_room',
    CLIENT_LEAVE_ROOM: 'client_leave_room',
    CLIENT_SELECT_UNIT: 'client_select_unit',
    CLIENT_DESELECT_UNIT: 'client_deselect_unit',
    CLIENT_MOVE_UNIT: 'client_move_unit',
    CLIENT_ATTACK: 'client_attack',
    CLIENT_HEAL: 'client_heal',
    CLIENT_WAIT: 'client_wait',
    CLIENT_END_TURN: 'client_end_turn',
    CLIENT_CHAT: 'client_chat',

    SERVER_ROOM_STATE: 'server_room_state',
    SERVER_GAME_START: 'server_game_start',
    SERVER_TURN_CHANGE: 'server_turn_change',
    SERVER_WEATHER_CHANGE: 'server_weather_change',
    SERVER_UNIT_SELECTED: 'server_unit_selected',
    SERVER_UNIT_DESELECTED: 'server_unit_deselected',
    SERVER_UNIT_MOVED: 'server_unit_moved',
    SERVER_COMBAT_RESULT: 'server_combat_result',
    SERVER_HEAL_RESULT: 'server_heal_result',
    SERVER_UNIT_WAITED: 'server_unit_waited',
    SERVER_UNIT_DIED: 'server_unit_died',
    SERVER_PHASE_CHANGE: 'server_phase_change',
    SERVER_CHAT: 'server_chat',
    SERVER_ERROR: 'server_error',
    SERVER_PING: 'server_ping',
    CLIENT_PONG: 'client_pong',
    SERVER_GAME_OVER: 'server_game_over'
  };

  let _msgIdCounter = 0;

  function nextMsgId() {
    _msgIdCounter++;
    return _msgIdCounter;
  }

  function encode(type, payload) {
    const msg = {
      id: nextMsgId(),
      type: type,
      timestamp: Date.now(),
      payload: payload || {}
    };
    return JSON.stringify(msg);
  }

  function decode(raw) {
    try {
      const msg = JSON.parse(raw);
      if (!msg.type) {
        return { error: 'Missing message type' };
      }
      return msg;
    } catch (e) {
      return { error: 'Invalid JSON: ' + e.message };
    }
  }

  function buildClientJoinRoom(roomId, playerName) {
    return encode(MSG_TYPE.CLIENT_JOIN_ROOM, {
      roomId: roomId,
      playerName: playerName
    });
  }

  function buildClientLeaveRoom(roomId) {
    return encode(MSG_TYPE.CLIENT_LEAVE_ROOM, {
      roomId: roomId
    });
  }

  function buildClientSelectUnit(unitId) {
    return encode(MSG_TYPE.CLIENT_SELECT_UNIT, {
      unitId: unitId
    });
  }

  function buildClientDeselectUnit() {
    return encode(MSG_TYPE.CLIENT_DESELECT_UNIT, {});
  }

  function buildClientMoveUnit(unitId, path) {
    return encode(MSG_TYPE.CLIENT_MOVE_UNIT, {
      unitId: unitId,
      path: path
    });
  }

  function buildClientAttack(attackerId, targetId) {
    return encode(MSG_TYPE.CLIENT_ATTACK, {
      attackerId: attackerId,
      targetId: targetId
    });
  }

  function buildClientHeal(healerId, targetId) {
    return encode(MSG_TYPE.CLIENT_HEAL, {
      healerId: healerId,
      targetId: targetId
    });
  }

  function buildClientWait(unitId) {
    return encode(MSG_TYPE.CLIENT_WAIT, {
      unitId: unitId
    });
  }

  function buildClientEndTurn() {
    return encode(MSG_TYPE.CLIENT_END_TURN, {});
  }

  function buildClientChat(text) {
    return encode(MSG_TYPE.CLIENT_CHAT, {
      text: text
    });
  }

  function buildServerRoomState(roomState) {
    return encode(MSG_TYPE.SERVER_ROOM_STATE, roomState);
  }

  function buildServerGameStart(gameState) {
    return encode(MSG_TYPE.SERVER_GAME_START, gameState);
  }

  function buildServerTurnChange(turnNumber, team) {
    return encode(MSG_TYPE.SERVER_TURN_CHANGE, {
      turnNumber: turnNumber,
      team: team
    });
  }

  function buildServerUnitSelected(unitId, playerId) {
    return encode(MSG_TYPE.SERVER_UNIT_SELECTED, {
      unitId: unitId,
      playerId: playerId
    });
  }

  function buildServerUnitDeselected(unitId) {
    return encode(MSG_TYPE.SERVER_UNIT_DESELECTED, {
      unitId: unitId
    });
  }

  function buildServerUnitMoved(unitId, path, finalX, finalY) {
    return encode(MSG_TYPE.SERVER_UNIT_MOVED, {
      unitId: unitId,
      path: path,
      finalX: finalX,
      finalY: finalY
    });
  }

  function buildServerCombatResult(attacker, defender, rounds, attackerDied, defenderDied) {
    return encode(MSG_TYPE.SERVER_COMBAT_RESULT, {
      attacker: attacker,
      defender: defender,
      rounds: rounds,
      attackerDied: attackerDied,
      defenderDied: defenderDied
    });
  }

  function buildServerHealResult(healerId, targetId, healAmount, targetHpAfter) {
    return encode(MSG_TYPE.SERVER_HEAL_RESULT, {
      healerId: healerId,
      targetId: targetId,
      healAmount: healAmount,
      targetHpAfter: targetHpAfter
    });
  }

  function buildServerUnitWaited(unitId) {
    return encode(MSG_TYPE.SERVER_UNIT_WAITED, {
      unitId: unitId
    });
  }

  function buildServerUnitDied(unitId) {
    return encode(MSG_TYPE.SERVER_UNIT_DIED, {
      unitId: unitId
    });
  }

  function buildServerPhaseChange(phase) {
    return encode(MSG_TYPE.SERVER_PHASE_CHANGE, {
      phase: phase
    });
  }

  function buildServerChat(playerName, text) {
    return encode(MSG_TYPE.SERVER_CHAT, {
      playerName: playerName,
      text: text
    });
  }

  function buildServerError(errorCode, errorMessage) {
    return encode(MSG_TYPE.SERVER_ERROR, {
      code: errorCode,
      message: errorMessage
    });
  }

  function buildServerGameOver(winner) {
    return encode(MSG_TYPE.SERVER_GAME_OVER, {
      winner: winner
    });
  }

  function buildServerWeatherChange(weatherId, weatherName, description, turnNumber) {
    return encode(MSG_TYPE.SERVER_WEATHER_CHANGE, {
      weatherId: weatherId,
      weatherName: weatherName,
      description: description,
      turnNumber: turnNumber
    });
  }

  function buildServerPing() {
    return encode(MSG_TYPE.SERVER_PING, {
      timestamp: Date.now()
    });
  }

  function buildClientPong() {
    return encode(MSG_TYPE.CLIENT_PONG, {
      timestamp: Date.now()
    });
  }

  function isValidType(type) {
    for (const key in MSG_TYPE) {
      if (MSG_TYPE[key] === type) return true;
    }
    return false;
  }

  return {
    MSG_TYPE,
    encode,
    decode,
    isValidType,
    buildClientJoinRoom,
    buildClientLeaveRoom,
    buildClientSelectUnit,
    buildClientDeselectUnit,
    buildClientMoveUnit,
    buildClientAttack,
    buildClientHeal,
    buildClientWait,
    buildClientEndTurn,
    buildClientChat,
    buildServerRoomState,
    buildServerGameStart,
    buildServerTurnChange,
    buildServerWeatherChange,
    buildServerUnitSelected,
    buildServerUnitDeselected,
    buildServerUnitMoved,
    buildServerCombatResult,
    buildServerHealResult,
    buildServerUnitWaited,
    buildServerUnitDied,
    buildServerPhaseChange,
    buildServerChat,
    buildServerError,
    buildServerGameOver,
    buildServerPing,
    buildClientPong
  };
}));
