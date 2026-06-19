const GridSystem = require('../shared/grid.js');
const CombatSystem = require('../shared/combat.js');
const TurnState = require('../shared/turnState.js');
const WeatherSystem = require('../shared/weather.js');

let _roomIdCounter = 0;

function nextRoomId() {
  _roomIdCounter++;
  return `room_${_roomIdCounter}`;
}

function createGameRoom(hostPlayerId, hostPlayerName) {
  const roomId = nextRoomId();

  const grid = GridSystem.createGrid(12, 10, 'plain');
  _setupDefaultTerrain(grid);

  const units = _createDefaultUnits();

  const turnState = TurnState.createTurnState('player', 'enemy');
  const beginState = TurnState.beginPlayerSelection(TurnState.startPlayerTurn(turnState));

  const room = {
    id: roomId,
    name: `${hostPlayerName}的房间`,
    players: {},
    maxPlayers: 2,
    gameStarted: false,
    grid: grid,
    units: units,
    turnState: beginState,
    createdAt: Date.now(),
    _operationLock: false,
    _lockOwner: null,
    _processedMessageIds: new Set(),
    _lastSnapshot: null
  };

  addPlayerToRoom(room, hostPlayerId, hostPlayerName, 'player');
  _snapshotRoomState(room);

  return room;
}

function _snapshotRoomState(room) {
  try {
    room._lastSnapshot = JSON.stringify({
      units: room.units.map(u => ({ id: u.id, x: u.x, y: u.y, hasMoved: u.hasMoved, hasActed: u.hasActed })),
      turnState: { phase: room.turnState.phase, selectedUnitId: room.turnState.selectedUnitId }
    });
  } catch (e) {}
}

function _validateStateConsistency(room, operation) {
  if (!room._lastSnapshot) return true;
  try {
    const snap = JSON.parse(room._lastSnapshot);
    for (const snapUnit of snap.units) {
      const realUnit = room.units.find(u => u.id === snapUnit.id);
      if (!realUnit) continue;
      if (snapUnit.hasMoved === true && realUnit.hasMoved === false) {
        console.error(`[CONSISTENCY ERROR] ${operation}: Unit ${realUnit.id} hasMoved rolled back!`);
        realUnit.hasMoved = true;
      }
      if (snapUnit.hasActed === true && realUnit.hasActed === false) {
        console.error(`[CONSISTENCY ERROR] ${operation}: Unit ${realUnit.id} hasActed rolled back!`);
        realUnit.hasActed = true;
      }
    }
  } catch (e) {}
  return true;
}

function _acquireRoomLock(room, operation, messageId) {
  if (room._operationLock) {
    console.warn(`[LOCK CONFLICT] ${operation} blocked by ${room._lockOwner}`);
    return false;
  }
  if (messageId && room._processedMessageIds.has(messageId)) {
    console.warn(`[REPLAY DETECTED] Duplicate message id: ${messageId}`);
    return false;
  }
  room._operationLock = true;
  room._lockOwner = operation;
  if (messageId) {
    room._processedMessageIds.add(messageId);
    if (room._processedMessageIds.size > 500) {
      const idsArr = Array.from(room._processedMessageIds);
      room._processedMessageIds = new Set(idsArr.slice(-250));
    }
  }
  return true;
}

function _releaseRoomLock(room) {
  room._operationLock = false;
  room._lockOwner = null;
  _snapshotRoomState(room);
}

function _setupDefaultTerrain(grid) {
  GridSystem.setTerrain(grid, 3, 3, 'forest');
  GridSystem.setTerrain(grid, 4, 3, 'forest');
  GridSystem.setTerrain(grid, 3, 4, 'forest');
  GridSystem.setTerrain(grid, 8, 6, 'forest');
  GridSystem.setTerrain(grid, 9, 6, 'forest');
  GridSystem.setTerrain(grid, 8, 7, 'forest');

  GridSystem.setTerrain(grid, 5, 2, 'mountain');
  GridSystem.setTerrain(grid, 6, 7, 'mountain');

  GridSystem.setTerrain(grid, 2, 5, 'water');
  GridSystem.setTerrain(grid, 9, 4, 'water');

  GridSystem.setTerrain(grid, 1, 1, 'fort');
  GridSystem.setTerrain(grid, 10, 8, 'fort');
}

function _createDefaultUnits() {
  const units = [];

  const playerLord = CombatSystem.createUnit('lord', 'player', 3, 1, 1, '领主 阿尔伯特');
  CombatSystem.addWeaponToUnit(playerLord, 'silver_sword');
  units.push(playerLord);

  const playerKnight = CombatSystem.createUnit('knight', 'player', 2, 0, 2, '骑士 盖文');
  CombatSystem.addWeaponToUnit(playerKnight, 'iron_sword');
  CombatSystem.addWeaponToUnit(playerKnight, 'iron_lance');
  units.push(playerKnight);

  const playerArcher = CombatSystem.createUnit('archer', 'player', 2, 2, 0, '弓箭手 莉娜');
  CombatSystem.addWeaponToUnit(playerArcher, 'iron_bow');
  units.push(playerArcher);

  const playerMage = CombatSystem.createUnit('mage', 'player', 2, 1, 3, '法师 梅林');
  CombatSystem.addWeaponToUnit(playerMage, 'fire_tome');
  units.push(playerMage);

  const playerHealer = CombatSystem.createUnit('healer', 'player', 2, 0, 4, '修女 艾琳');
  CombatSystem.addWeaponToUnit(playerHealer, 'heal_staff');
  CombatSystem.addWeaponToUnit(playerHealer, 'physic_staff');
  units.push(playerHealer);

  const playerMerc = CombatSystem.createUnit('mercenary', 'player', 2, 2, 2, '佣兵 杰克');
  CombatSystem.addWeaponToUnit(playerMerc, 'steel_sword');
  units.push(playerMerc);

  const enemyLord = CombatSystem.createUnit('lord', 'enemy', 3, 10, 8, '敌方领主');
  CombatSystem.addWeaponToUnit(enemyLord, 'steel_sword');
  units.push(enemyLord);

  const enemyKnight1 = CombatSystem.createUnit('knight', 'enemy', 2, 11, 7, '敌方骑士A');
  CombatSystem.addWeaponToUnit(enemyKnight1, 'iron_lance');
  units.push(enemyKnight1);

  const enemyKnight2 = CombatSystem.createUnit('knight', 'enemy', 2, 11, 9, '敌方骑士B');
  CombatSystem.addWeaponToUnit(enemyKnight2, 'iron_sword');
  units.push(enemyKnight2);

  const enemyArcher = CombatSystem.createUnit('archer', 'enemy', 2, 9, 9, '敌方弓手');
  CombatSystem.addWeaponToUnit(enemyArcher, 'iron_bow');
  units.push(enemyArcher);

  const enemyMage = CombatSystem.createUnit('mage', 'enemy', 2, 10, 6, '敌方法师');
  CombatSystem.addWeaponToUnit(enemyMage, 'thunder_tome');
  units.push(enemyMage);

  const enemyMerc = CombatSystem.createUnit('mercenary', 'enemy', 2, 9, 7, '敌方佣兵');
  CombatSystem.addWeaponToUnit(enemyMerc, 'iron_sword');
  units.push(enemyMerc);

  return units;
}

function addPlayerToRoom(room, playerId, playerName, team) {
  if (Object.keys(room.players).length >= room.maxPlayers) {
    return { success: false, reason: 'Room is full' };
  }

  room.players[playerId] = {
    id: playerId,
    name: playerName,
    team: team || (Object.keys(room.players).length === 0 ? 'player' : 'enemy'),
    joinedAt: Date.now()
  };

  return { success: true };
}

function removePlayerFromRoom(room, playerId) {
  if (room.players[playerId]) {
    delete room.players[playerId];
    return true;
  }
  return false;
}

function getUnitById(room, unitId) {
  return room.units.find(u => u.id === unitId);
}

function getUnitsByTeam(room, team) {
  return room.units.filter(u => u.team === team);
}

function getPlayerTeam(room, playerId) {
  const player = room.players[playerId];
  return player ? player.team : null;
}

function canPlayerControlUnit(room, playerId, unitId) {
  const team = getPlayerTeam(room, playerId);
  const unit = getUnitById(room, unitId);
  return team && unit && unit.team === team;
}

function isCurrentPlayerTurn(room, playerId) {
  const team = getPlayerTeam(room, playerId);
  return room.turnState.currentTeam === team;
}

function handleSelectUnit(room, playerId, unitId, msgId) {
  if (!_acquireRoomLock(room, 'selectUnit', msgId)) {
    return { success: false, error: 'Server busy, please try again later' };
  }
  _validateStateConsistency(room, 'selectUnit');

  try {
    if (!isCurrentPlayerTurn(room, playerId)) {
      return { success: false, error: 'Not your turn' };
    }
    if (!canPlayerControlUnit(room, playerId, unitId)) {
      return { success: false, error: 'Cannot control this unit' };
    }

    const unit = getUnitById(room, unitId);
    if (!unit) return { success: false, error: 'Unit not found' };

    if (unit.hasMoved === true && unit.hasActed === true) {
      return { success: false, error: 'Unit has finished this turn' };
    }

    if (!TurnState.canSelectUnit(room.turnState, unit)) {
      return { success: false, error: 'Cannot select this unit' };
    }

    const newState = TurnState.selectUnit(room.turnState, unit);
    if (!newState) {
      return { success: false, error: 'Failed to select unit' };
    }

    room.turnState = newState;
    return { success: true, unitId: unitId };
  } finally {
    _releaseRoomLock(room);
  }
}

function handleDeselectUnit(room, playerId, msgId) {
  if (!_acquireRoomLock(room, 'deselectUnit', msgId)) {
    return { success: false, error: 'Server busy' };
  }

  try {
    if (!isCurrentPlayerTurn(room, playerId)) {
      return { success: false, error: 'Not your turn' };
    }

    const unitId = room.turnState.selectedUnitId;
    const newState = TurnState.deselectUnit(room.turnState);
    room.turnState = newState;

    return { success: true, unitId: unitId };
  } finally {
    _releaseRoomLock(room);
  }
}

function handleMoveUnit(room, playerId, unitId, path, msgId) {
  if (!_acquireRoomLock(room, 'moveUnit', msgId)) {
    return { success: false, error: 'Server busy, please try again later' };
  }
  _validateStateConsistency(room, 'moveUnit');

  try {
    if (!isCurrentPlayerTurn(room, playerId)) {
      return { success: false, error: 'Not your turn' };
    }
    if (!canPlayerControlUnit(room, playerId, unitId)) {
      return { success: false, error: 'Cannot control this unit' };
    }

    const unit = getUnitById(room, unitId);
    if (!unit) return { success: false, error: 'Unit not found' };

    if (unit.hasMoved === true) {
      console.error(`[CHEAT DETECTED] Player ${playerId} tried to move unit ${unitId} twice!`);
      return { success: false, error: 'Unit has already moved this turn' };
    }

    if (room.turnState.selectedUnitId !== unitId) {
      return { success: false, error: 'Unit is not selected' };
    }

    if (!TurnState.canMoveUnit(room.turnState, unit)) {
      return { success: false, error: 'Unit cannot move' };
    }

    if (!path || path.length < 2) {
      return { success: false, error: 'Invalid path' };
    }

    const startPos = path[0];
    const endPos = path[path.length - 1];

    if (startPos.x !== unit.x || startPos.y !== unit.y) {
      return { success: false, error: 'Path does not start at unit position' };
    }

    const findResult = GridSystem.findPath(
      room.grid,
      unit.x, unit.y,
      endPos.x, endPos.y,
      WeatherSystem.getEffectiveMove(unit, room.turnState.weather),
      room.units.filter(u => u.isAlive),
      unit.classId
    );

    if (!findResult) {
      return { success: false, error: 'No valid path to destination' };
    }

    const newState = TurnState.setPendingMove(room.turnState, findResult.path);
    if (!newState) {
      return { success: false, error: 'Failed to set move' };
    }

    const confirmedState = TurnState.confirmMove(newState);
    if (!confirmedState) {
      return { success: false, error: 'Failed to confirm move' };
    }

    unit.x = endPos.x;
    unit.y = endPos.y;
    Object.defineProperty(unit, 'hasMoved', {
      value: true,
      writable: true,
      configurable: true,
      enumerable: true
    });
    unit.hasMoved = true;
    room.turnState = confirmedState;

    return {
      success: true,
      unitId: unitId,
      path: findResult.path,
      finalX: endPos.x,
      finalY: endPos.y
    };
  } finally {
    _releaseRoomLock(room);
  }
}

function handleAttack(room, playerId, attackerId, targetId, msgId) {
  if (!_acquireRoomLock(room, 'attack', msgId)) {
    return { success: false, error: 'Server busy' };
  }
  _validateStateConsistency(room, 'attack');

  try {
    if (!isCurrentPlayerTurn(room, playerId)) {
      return { success: false, error: 'Not your turn' };
    }
    if (!canPlayerControlUnit(room, playerId, attackerId)) {
      return { success: false, error: 'Cannot control this unit' };
    }
    if (canPlayerControlUnit(room, playerId, targetId)) {
      return { success: false, error: 'Cannot attack own unit' };
    }

    const attacker = getUnitById(room, attackerId);
    const target = getUnitById(room, targetId);

    if (!attacker || !target) {
      return { success: false, error: 'Unit not found' };
    }
    if (!attacker.isAlive || !target.isAlive) {
      return { success: false, error: 'Unit is already dead' };
    }

    if (attacker.hasActed === true) {
      console.error(`[CHEAT DETECTED] Player ${playerId} tried to attack twice with unit ${attackerId}`);
      return { success: false, error: 'Unit has already acted this turn' };
    }

    if (room.turnState.selectedUnitId !== attackerId) {
      return { success: false, error: 'Unit is not selected' };
    }

    if (!TurnState.canPerformAction(room.turnState, attacker, TurnState.ACTION_TYPE.ATTACK)) {
      return { success: false, error: 'Unit cannot attack' };
    }
    if (!attacker.equippedWeapon || attacker.equippedWeapon.isHeal) {
      return { success: false, error: 'No attack weapon equipped' };
    }

    const dist = GridSystem.manhattanDistance(
      { x: attacker.x, y: attacker.y },
      { x: target.x, y: target.y }
    );
    const weapon = attacker.equippedWeapon;
    const rangeMod = WeatherSystem.getRangeModifier(attacker.classId, room.turnState.weather);
    const effectiveMinRange = Math.max(1, weapon.minRange + rangeMod);
    const effectiveMaxRange = Math.max(1, weapon.maxRange + rangeMod);
    if (dist < effectiveMinRange || dist > effectiveMaxRange) {
      return { success: false, error: 'Target out of attack range' };
    }

    const targetTile = GridSystem.getTile(room.grid, target.x, target.y);
    const targetTerrain = targetTile ? targetTile.terrain : null;

    const combatResult = CombatSystem.simulateCombat(
      attacker, target, targetTerrain, null, room.turnState.weather
    );

    const newAttacker = combatResult.attacker;
    const newDefender = combatResult.defender;

    Object.assign(attacker, newAttacker);
    Object.assign(target, newDefender);

    attacker.hasActed = true;
    attacker.hasMoved = true;

    let attackerDied = false;
    let defenderDied = false;

    if (attacker.currentHp <= 0) {
      attacker.isAlive = false;
      attackerDied = true;
    }
    if (target.currentHp <= 0) {
      target.isAlive = false;
      defenderDied = true;
    }

    const phaseState = TurnState.setPendingAction(
      room.turnState,
      TurnState.ACTION_TYPE.ATTACK,
      targetId,
      target.x, target.y
    );
    const executingState = TurnState.executeAction(phaseState || room.turnState);
    const finishedState = TurnState.finishUnitAction(executingState || room.turnState);
    room.turnState = finishedState || TurnState.forceFinishUnit(room.turnState) || room.turnState;

    const winner = TurnState.checkGameOver(room.units);
    if (winner) {
      room.turnState = TurnState.setGameOver(room.turnState, winner);
      room.gameOver = true;
    }

    return {
      success: true,
      attacker: attacker,
      defender: target,
      rounds: combatResult.rounds,
      attackerDied: attackerDied,
      defenderDied: defenderDied,
      gameOver: winner ? { winner: winner } : null
    };
  } finally {
    _releaseRoomLock(room);
  }
}

function handleHeal(room, playerId, healerId, targetId, msgId) {
  if (!_acquireRoomLock(room, 'heal', msgId)) {
    return { success: false, error: 'Server busy' };
  }
  _validateStateConsistency(room, 'heal');

  try {
    if (!isCurrentPlayerTurn(room, playerId)) {
      return { success: false, error: 'Not your turn' };
    }
    if (!canPlayerControlUnit(room, playerId, healerId)) {
      return { success: false, error: 'Cannot control this unit' };
    }
    if (!canPlayerControlUnit(room, playerId, targetId)) {
      return { success: false, error: 'Can only heal allied units' };
    }

    const healer = getUnitById(room, healerId);
    const target = getUnitById(room, targetId);

    if (!healer || !target) {
      return { success: false, error: 'Unit not found' };
    }
    if (!healer.isAlive || !target.isAlive) {
      return { success: false, error: 'Unit is already dead' };
    }

    if (healer.hasActed === true) {
      console.error(`[CHEAT DETECTED] Player ${playerId} double heal attempt on unit ${healerId}`);
      return { success: false, error: 'Unit has already acted this turn' };
    }

    if (room.turnState.selectedUnitId !== healerId) {
      return { success: false, error: 'Unit is not selected' };
    }

    if (!TurnState.canPerformAction(room.turnState, healer, TurnState.ACTION_TYPE.HEAL)) {
      return { success: false, error: 'Unit cannot heal' };
    }

    const staffWeapon = healer.inventory.find(w => w.isHeal && w.currentUses > 0);
    if (!staffWeapon) {
      return { success: false, error: 'No heal staff available' };
    }

    const dist = GridSystem.manhattanDistance(
      { x: healer.x, y: healer.y },
      { x: target.x, y: target.y }
    );
    const rangeMod = WeatherSystem.getRangeModifier(healer.classId, room.turnState.weather);
    const effectiveMinRange = Math.max(1, staffWeapon.minRange + rangeMod);
    const effectiveMaxRange = Math.max(1, staffWeapon.maxRange + rangeMod);
    if (dist < effectiveMinRange || dist > effectiveMaxRange) {
      return { success: false, error: 'Target out of heal range' };
    }

    const healAmount = CombatSystem.calculateHeal(healer, target, staffWeapon);
    if (healAmount <= 0) {
      return { success: false, error: 'Target is at full health' };
    }

    const newHp = CombatSystem.healUnit(target, healAmount);
    staffWeapon.currentUses--;

    healer.hasActed = true;
    healer.hasMoved = true;

    const phaseState = TurnState.setPendingAction(
      room.turnState, TurnState.ACTION_TYPE.HEAL,
      targetId, target.x, target.y
    );
    const executingState = TurnState.executeAction(phaseState || room.turnState);
    const finishedState = TurnState.finishUnitAction(executingState || room.turnState);
    room.turnState = finishedState || TurnState.forceFinishUnit(room.turnState) || room.turnState;

    return {
      success: true,
      healerId: healerId,
      targetId: targetId,
      healAmount: healAmount,
      targetHpAfter: newHp
    };
  } finally {
    _releaseRoomLock(room);
  }
}

function handleWait(room, playerId, unitId, msgId) {
  if (!_acquireRoomLock(room, 'wait', msgId)) {
    return { success: false, error: 'Server busy' };
  }
  _validateStateConsistency(room, 'wait');

  try {
    if (!isCurrentPlayerTurn(room, playerId)) {
      return { success: false, error: 'Not your turn' };
    }
    if (!canPlayerControlUnit(room, playerId, unitId)) {
      return { success: false, error: 'Cannot control this unit' };
    }

    const unit = getUnitById(room, unitId);
    if (!unit || !unit.isAlive) {
      return { success: false, error: 'Unit not found or dead' };
    }

    if (unit.hasActed === true) {
      console.error(`[CHEAT DETECTED] Player ${playerId} double wait on unit ${unitId}`);
      return { success: false, error: 'Unit has already finished' };
    }

    if (room.turnState.selectedUnitId !== unitId) {
      return { success: false, error: 'Unit is not selected' };
    }

    unit.hasMoved = true;
    unit.hasActed = true;

    const phaseState = TurnState.setPendingAction(
      room.turnState, TurnState.ACTION_TYPE.WAIT,
      null, unit.x, unit.y
    );
    const executingState = TurnState.executeAction(phaseState || room.turnState);
    const finishedState = TurnState.finishUnitAction(executingState || room.turnState);
    room.turnState = finishedState || TurnState.forceFinishUnit(room.turnState) || room.turnState;

    return { success: true, unitId: unitId };
  } finally {
    _releaseRoomLock(room);
  }
}

function handleEndTurn(room, playerId, msgId) {
  if (!_acquireRoomLock(room, 'endTurn', msgId)) {
    return { success: false, error: 'Server busy' };
  }

  try {
    if (!isCurrentPlayerTurn(room, playerId)) {
      return { success: false, error: 'Not your turn' };
    }

    const currentTeam = room.turnState.currentTeam;
    const allUnits = room.units.filter(u => u.team === currentTeam && u.isAlive);
    for (const unit of allUnits) {
      CombatSystem.resetUnitTurn(unit);
    }

    const endedState = TurnState.endPlayerTurn(room.turnState);
    if (!endedState) {
      return { success: false, error: 'Cannot end turn now' };
    }

    room.turnState = TurnState.startEnemyTurn(endedState);

    return {
      success: true,
      turnNumber: room.turnState.turnNumber,
      team: room.turnState.currentTeam,
      phase: room.turnState.phase
    };
  } finally {
    _releaseRoomLock(room);
  }
}

function handleStartEnemyTurnAI(room) {
  const enemyUnits = room.units.filter(u => u.team === 'enemy' && u.isAlive);
  const actions = [];

  for (const enemy of enemyUnits) {
    const action = _simpleEnemyAI(room, enemy);
    if (action) {
      actions.push(action);
    }
  }

  return actions;
}

function _simpleEnemyAI(room, enemy) {
  const playerUnits = room.units.filter(u => u.team === 'player' && u.isAlive);
  if (playerUnits.length === 0) return null;

  let nearestTarget = null;
  let nearestDist = Infinity;
  for (const player of playerUnits) {
    const dist = GridSystem.manhattanDistance(
      { x: enemy.x, y: enemy.y },
      { x: player.x, y: player.y }
    );
    if (dist < nearestDist) {
      nearestDist = dist;
      nearestTarget = player;
    }
  }

  if (!nearestTarget) return null;

  const weather = room.turnState.weather;
  const weapon = enemy.equippedWeapon;

  if (weapon && !weapon.isHeal) {
    const rangeMod = WeatherSystem.getRangeModifier(enemy.classId, weather);
    const effectiveMinRange = Math.max(1, weapon.minRange + rangeMod);
    const effectiveMaxRange = Math.max(1, weapon.maxRange + rangeMod);
    if (nearestDist >= effectiveMinRange && nearestDist <= effectiveMaxRange) {
      return { type: 'attack', attacker: enemy, target: nearestTarget };
    }
  }

  const effectiveMove = WeatherSystem.getEffectiveMove(enemy, weather);
  const movable = GridSystem.getMovableRange(
    room.grid, enemy.x, enemy.y, effectiveMove,
    room.units.filter(u => u.isAlive),
    enemy.classId
  );

  let bestMove = null;
  let bestDist = nearestDist;

  for (const tile of movable) {
    const dist = GridSystem.manhattanDistance(tile, nearestTarget);
    if (dist < bestDist) {
      bestDist = dist;
      bestMove = tile;
    }
  }

  if (bestMove) {
    const pathResult = GridSystem.findPath(
      room.grid, enemy.x, enemy.y, bestMove.x, bestMove.y,
      effectiveMove, room.units.filter(u => u.isAlive),
      enemy.classId
    );

    if (pathResult) {
      enemy.x = bestMove.x;
      enemy.y = bestMove.y;
      enemy.hasMoved = true;

      const newDist = GridSystem.manhattanDistance(
        { x: enemy.x, y: enemy.y },
        { x: nearestTarget.x, y: nearestTarget.y }
      );

      if (weapon && !weapon.isHeal) {
        const rangeMod = WeatherSystem.getRangeModifier(enemy.classId, weather);
        const effectiveMinRange = Math.max(1, weapon.minRange + rangeMod);
        const effectiveMaxRange = Math.max(1, weapon.maxRange + rangeMod);
        if (newDist >= effectiveMinRange && newDist <= effectiveMaxRange) {
          const targetTile = GridSystem.getTile(room.grid, nearestTarget.x, nearestTarget.y);
          const targetTerrain = targetTile ? targetTile.terrain : null;
          const combatResult = CombatSystem.simulateCombat(
            enemy, nearestTarget, targetTerrain, null, weather
          );

          Object.assign(enemy, combatResult.attacker);
          Object.assign(nearestTarget, combatResult.defender);

          enemy.hasActed = true;

          if (nearestTarget.currentHp <= 0) {
            nearestTarget.isAlive = false;
          }
          if (enemy.currentHp <= 0) {
            enemy.isAlive = false;
          }

          return {
            type: 'move_and_attack',
            unit: enemy,
            path: pathResult.path,
            target: nearestTarget,
            combat: combatResult
          };
        }
      }

      return { type: 'move', unit: enemy, path: pathResult.path };
    }
  }

  return null;
}

function finishEnemyTurn(room) {
  const playerUnits = room.units.filter(u => u.team === 'player' && u.isAlive);
  for (const unit of playerUnits) {
    CombatSystem.resetUnitTurn(unit);
  }

  const winner = TurnState.checkGameOver(room.units);
  if (winner) {
    room.turnState = TurnState.setGameOver(room.turnState, winner);
    room.gameOver = true;
    return { gameOver: true, winner: winner };
  }

  const endState = TurnState.endEnemyTurn(room.turnState);
  if (endState) {
    const beginState = TurnState.beginPlayerSelection(TurnState.startPlayerTurn(endState));
    if (beginState) {
      room.turnState = beginState;
    }
  }

  return {
    turnNumber: room.turnState.turnNumber,
    team: room.turnState.currentTeam
  };
}

function getRoomStateForClient(room, playerId) {
  return {
    roomId: room.id,
    roomName: room.name,
    players: Object.values(room.players).map(p => ({
      id: p.id,
      name: p.name,
      team: p.team
    })),
    gameStarted: room.gameStarted,
    grid: {
      width: room.grid.width,
      height: room.grid.height,
      tiles: room.grid.tiles.map(row => row.map(t => ({
        x: t.x,
        y: t.y,
        terrainId: t.terrain.id
      })))
    },
    units: room.units.map(u => ({
      id: u.id,
      name: u.name,
      classId: u.classId,
      className: u.className,
      team: u.team,
      level: u.level,
      x: u.x,
      y: u.y,
      maxHp: u.maxHp,
      currentHp: u.currentHp,
      stats: u.stats,
      move: u.move,
      color: u.color,
      weaponTypes: u.weaponTypes,
      equippedWeapon: u.equippedWeapon ? {
        id: u.equippedWeapon.id,
        name: u.equippedWeapon.name,
        type: u.equippedWeapon.type,
        mt: u.equippedWeapon.mt,
        hit: u.equippedWeapon.hit,
        crit: u.equippedWeapon.crit,
        minRange: u.equippedWeapon.minRange,
        maxRange: u.equippedWeapon.maxRange,
        isHeal: u.equippedWeapon.isHeal || false
      } : null,
      inventory: u.inventory.map(w => ({
        id: w.id,
        name: w.name,
        type: w.type,
        mt: w.mt,
        hit: w.hit,
        crit: w.crit,
        minRange: w.minRange,
        maxRange: w.maxRange,
        currentUses: w.currentUses,
        isHeal: w.isHeal || false
      })),
      hasMoved: u.hasMoved,
      hasActed: u.hasActed,
      isAlive: u.isAlive
    })),
    turnState: {
      phase: room.turnState.phase,
      currentTeam: room.turnState.currentTeam,
      turnNumber: room.turnState.turnNumber,
      selectedUnitId: room.turnState.selectedUnitId,
      winner: room.turnState.winner || null,
      weather: room.turnState.weather
    },
    yourTeam: getPlayerTeam(room, playerId),
    isYourTurn: isCurrentPlayerTurn(room, playerId)
  };
}

module.exports = {
  createGameRoom,
  addPlayerToRoom,
  removePlayerFromRoom,
  getUnitById,
  getUnitsByTeam,
  getPlayerTeam,
  canPlayerControlUnit,
  isCurrentPlayerTurn,
  handleSelectUnit,
  handleDeselectUnit,
  handleMoveUnit,
  handleAttack,
  handleHeal,
  handleWait,
  handleEndTurn,
  handleStartEnemyTurnAI,
  finishEnemyTurn,
  getRoomStateForClient
};
