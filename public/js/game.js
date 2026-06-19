(function () {
  const TILE_SIZE = 48;

  let gameState = {
    roomId: null,
    players: [],
    grid: null,
    units: [],
    turnState: null,
    yourTeam: null,
    isYourTurn: false,
    selectedUnitId: null,
    hoveredTile: null,
    movableRange: [],
    attackRange: [],
    healRange: [],
    pendingPath: null,
    moveMode: false,
    actionMode: null,
    combatAnimation: null,
    currentWeather: 'sunny',
    _pendingRequest: null,
    _pendingRequestType: null,
    _requestTimeout: null,
    _uiLocked: false
  };

  const LOCKABLE_ACTIONS = new Set([
    MessageCodec.MSG_TYPE.CLIENT_SELECT_UNIT,
    MessageCodec.MSG_TYPE.CLIENT_DESELECT_UNIT,
    MessageCodec.MSG_TYPE.CLIENT_MOVE_UNIT,
    MessageCodec.MSG_TYPE.CLIENT_ATTACK,
    MessageCodec.MSG_TYPE.CLIENT_HEAL,
    MessageCodec.MSG_TYPE.CLIENT_WAIT,
    MessageCodec.MSG_TYPE.CLIENT_END_TURN
  ]);

  function _acquireUILock(actionType) {
    if (gameState._uiLocked) {
      console.warn('[UI LOCK] Blocked action:', actionType,
        'lock held by:', gameState._pendingRequestType);
      return false;
    }
    if (!LOCKABLE_ACTIONS.has(actionType)) return true;

    gameState._uiLocked = true;
    gameState._pendingRequestType = actionType;
    gameState._pendingRequest = Date.now();

    gameState._requestTimeout = setTimeout(() => {
      console.error('[UI LOCK TIMEOUT] Releasing lock for:', actionType);
      _releaseUILock(actionType);
    }, 5000);

    return true;
  }

  function _releaseUILock(actionType) {
    if (gameState._pendingRequestType !== actionType) {
      if (actionType === '__force__') {
        gameState._uiLocked = false;
        gameState._pendingRequestType = null;
        gameState._pendingRequest = null;
        clearTimeout(gameState._requestTimeout);
        return;
      }
      console.warn('[UI LOCK MISMATCH] expected:', gameState._pendingRequestType,
        'got:', actionType);
    }
    gameState._uiLocked = false;
    gameState._pendingRequestType = null;
    gameState._pendingRequest = null;
    clearTimeout(gameState._requestTimeout);
  }

  function _sendLocked(message, actionType) {
    if (!_acquireUILock(actionType)) return false;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(message);
      return true;
    }
    _releaseUILock(actionType);
    return false;
  }

  let ws = null;
  let canvas = null;
  let ctx = null;

  function init() {
    canvas = document.getElementById('gameCanvas');
    ctx = canvas.getContext('2d');

    canvas.width = 12 * TILE_SIZE;
    canvas.height = 10 * TILE_SIZE;

    canvas.addEventListener('click', handleCanvasClick);
    canvas.addEventListener('mousemove', handleCanvasMouseMove);
    canvas.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      handleRightClick();
    });

    document.getElementById('joinBtn').addEventListener('click', handleJoinRoom);
    document.getElementById('endTurnBtn').addEventListener('click', handleEndTurn);
    document.getElementById('waitBtn').addEventListener('click', handleWait);
    document.getElementById('attackBtn').addEventListener('click', handleAttackMode);
    document.getElementById('healBtn').addEventListener('click', handleHealMode);
    document.getElementById('cancelBtn').addEventListener('click', handleCancelAction);
    document.getElementById('chatInput').addEventListener('keypress', handleChatKeypress);

    resizeCanvas();
    window.addEventListener('resize', resizeCanvas);

    requestAnimationFrame(gameLoop);
  }

  function resizeCanvas() {
    const container = document.getElementById('canvasContainer');
    if (!container) return;

    const maxWidth = container.clientWidth;
    const maxHeight = window.innerHeight - 120;

    const scaleX = maxWidth / (12 * TILE_SIZE);
    const scaleY = maxHeight / (10 * TILE_SIZE);
    const scale = Math.min(scaleX, scaleY, 1.5);

    canvas.style.width = (12 * TILE_SIZE * scale) + 'px';
    canvas.style.height = (10 * TILE_SIZE * scale) + 'px';
  }

  function handleJoinRoom() {
    const playerName = document.getElementById('playerName').value.trim() || '玩家';
    const roomId = document.getElementById('roomId').value.trim() || '';

    const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${location.host}`;
    ws = new WebSocket(wsUrl);

    ws.onopen = function () {
      console.log('Connected to server');
      ws.send(MessageCodec.buildClientJoinRoom(roomId, playerName));
      document.getElementById('lobbyPanel').style.display = 'none';
      document.getElementById('gamePanel').style.display = 'flex';
    };

    ws.onmessage = function (event) {
      handleMessage(event.data);
    };

    ws.onclose = function () {
      console.log('Disconnected from server');
      addChatMessage('系统', '与服务器断开连接');
    };

    ws.onerror = function (err) {
      console.error('WebSocket error:', err);
    };
  }

  function handleMessage(raw) {
    const msg = MessageCodec.decode(raw);
    if (msg.error) {
      console.error('Message decode error:', msg.error);
      return;
    }

    switch (msg.type) {
      case MessageCodec.MSG_TYPE.SERVER_ROOM_STATE:
        handleRoomState(msg.payload);
        break;

      case MessageCodec.MSG_TYPE.SERVER_GAME_START:
        handleRoomState(msg.payload);
        addChatMessage('系统', '游戏开始！');
        break;

      case MessageCodec.MSG_TYPE.SERVER_TURN_CHANGE:
        _releaseUILock(MessageCodec.MSG_TYPE.CLIENT_END_TURN);
        handleTurnChange(msg.payload);
        break;

      case MessageCodec.MSG_TYPE.SERVER_WEATHER_CHANGE:
        handleWeatherChange(msg.payload);
        break;

      case MessageCodec.MSG_TYPE.SERVER_UNIT_SELECTED:
        _releaseUILock(MessageCodec.MSG_TYPE.CLIENT_SELECT_UNIT);
        handleUnitSelected(msg.payload);
        break;

      case MessageCodec.MSG_TYPE.SERVER_UNIT_DESELECTED:
        _releaseUILock(MessageCodec.MSG_TYPE.CLIENT_DESELECT_UNIT);
        handleUnitDeselected(msg.payload);
        break;

      case MessageCodec.MSG_TYPE.SERVER_UNIT_MOVED:
        _releaseUILock(MessageCodec.MSG_TYPE.CLIENT_MOVE_UNIT);
        handleUnitMoved(msg.payload);
        break;

      case MessageCodec.MSG_TYPE.SERVER_COMBAT_RESULT:
        _releaseUILock(MessageCodec.MSG_TYPE.CLIENT_ATTACK);
        handleCombatResult(msg.payload);
        break;

      case MessageCodec.MSG_TYPE.SERVER_HEAL_RESULT:
        _releaseUILock(MessageCodec.MSG_TYPE.CLIENT_HEAL);
        handleHealResult(msg.payload);
        break;

      case MessageCodec.MSG_TYPE.SERVER_UNIT_WAITED:
        _releaseUILock(MessageCodec.MSG_TYPE.CLIENT_WAIT);
        handleUnitWaited(msg.payload);
        break;

      case MessageCodec.MSG_TYPE.SERVER_UNIT_DIED:
        handleUnitDied(msg.payload);
        break;

      case MessageCodec.MSG_TYPE.SERVER_PHASE_CHANGE:
        handlePhaseChange(msg.payload);
        break;

      case MessageCodec.MSG_TYPE.SERVER_CHAT:
        handleChat(msg.payload);
        break;

      case MessageCodec.MSG_TYPE.SERVER_ERROR:
        console.error('Server error:', msg.payload);
        addChatMessage('错误', msg.payload.message);
        _releaseUILock('__force__');
        break;

      case MessageCodec.MSG_TYPE.SERVER_GAME_OVER:
        handleGameOver(msg.payload);
        break;
    }
  }

  function handleRoomState(payload) {
    gameState.roomId = payload.roomId;
    gameState.players = payload.players;
    gameState.grid = payload.grid;
    gameState.units = payload.units;
    gameState.turnState = payload.turnState;
    gameState.yourTeam = payload.yourTeam;
    gameState.isYourTurn = payload.isYourTurn;
    gameState.selectedUnitId = payload.turnState.selectedUnitId;
    if (payload.turnState && payload.turnState.weather) {
      gameState.currentWeather = payload.turnState.weather;
    }

    updateUI();
    recalculateRanges();
  }

  function handleWeatherChange(payload) {
    gameState.currentWeather = payload.weatherId;
    addChatMessage('系统', `天气变化：${payload.weatherName} - ${payload.description}`);
    updateUI();
    recalculateRanges();
  }

  function handleTurnChange(payload) {
    if (gameState.turnState) {
      gameState.turnState.turnNumber = payload.turnNumber;
      gameState.turnState.currentTeam = payload.team;
      gameState.isYourTurn = payload.team === gameState.yourTeam;
    }

    for (const unit of gameState.units) {
      if (unit.team === payload.team) {
        unit.hasMoved = false;
        unit.hasActed = false;
      }
    }

    gameState.selectedUnitId = null;
    gameState.movableRange = [];
    gameState.attackRange = [];
    gameState.healRange = [];
    gameState.pendingPath = null;
    gameState.moveMode = false;
    gameState.actionMode = null;

    const teamName = payload.team === 'player' ? '我方' : '敌方';
    addChatMessage('系统', `第 ${payload.turnNumber} 回合 - ${teamName}回合`);

    updateUI();
  }

  function handlePhaseChange(payload) {
    if (gameState.turnState) {
      gameState.turnState.phase = payload.phase;
    }
    updateUI();
  }

  function handleUnitSelected(payload) {
    gameState.selectedUnitId = payload.unitId;
    recalculateRanges();
    updateUI();
  }

  function handleUnitDeselected(payload) {
    if (gameState.selectedUnitId === payload.unitId) {
      gameState.selectedUnitId = null;
      gameState.movableRange = [];
      gameState.attackRange = [];
      gameState.healRange = [];
      gameState.pendingPath = null;
      gameState.moveMode = false;
      gameState.actionMode = null;
    }
    updateUI();
  }

  function handleUnitMoved(payload) {
    const unit = gameState.units.find(u => u.id === payload.unitId);
    if (unit) {
      unit.x = payload.finalX;
      unit.y = payload.finalY;
      unit.hasMoved = true;
    }

    gameState.pendingPath = null;
    gameState.moveMode = false;

    if (unit && unit.id === gameState.selectedUnitId) {
      if (gameState.turnState) {
        gameState.turnState.phase = 'player_action';
      }
      gameState.actionMode = null;
      recalculateActionRanges();
    }

    updateUI();
  }

  function handleCombatResult(payload) {
    const attacker = gameState.units.find(u => u.id === payload.attacker.id);
    const defender = gameState.units.find(u => u.id === payload.defender.id);

    if (attacker) {
      Object.assign(attacker, payload.attacker);
    }
    if (defender) {
      Object.assign(defender, payload.defender);
    }

    gameState.actionMode = null;
    gameState.combatAnimation = {
      rounds: payload.rounds,
      currentRound: 0,
      startTime: Date.now()
    };

    const attackerName = attacker ? attacker.name : '攻击方';
    const defenderName = defender ? defender.name : '防御方';
    addChatMessage('战斗', `${attackerName} 攻击了 ${defenderName}`);

    for (const round of payload.rounds) {
      if (round.hit) {
        const dmgName = round.attacker ? defenderName : attackerName;
        const critText = round.crit ? ' (暴击!)' : '';
        addChatMessage('战斗', `${dmgName} 受到 ${round.totalDamage} 点伤害${critText}`);
      } else {
        const missName = round.attacker ? defenderName : attackerName;
        addChatMessage('战斗', `${missName} 闪避了攻击`);
      }
    }

    if (payload.attackerDied || payload.defenderDied) {
      setTimeout(() => {
        gameState.selectedUnitId = null;
        gameState.attackRange = [];
        gameState.healRange = [];
        gameState.movableRange = [];
        updateUI();
      }, 1500);
    }

    updateUI();
  }

  function handleHealResult(payload) {
    const target = gameState.units.find(u => u.id === payload.targetId);
    if (target) {
      target.currentHp = payload.targetHpAfter;
    }

    gameState.actionMode = null;
    const targetName = target ? target.name : '目标';
    addChatMessage('治疗', `${targetName} 恢复了 ${payload.healAmount} 点生命`);
    updateUI();
  }

  function handleUnitWaited(payload) {
    const unit = gameState.units.find(u => u.id === payload.unitId);
    if (unit) {
      unit.hasMoved = true;
      unit.hasActed = true;
    }

    gameState.selectedUnitId = null;
    gameState.movableRange = [];
    gameState.attackRange = [];
    gameState.healRange = [];
    gameState.actionMode = null;
    updateUI();
  }

  function handleUnitDied(payload) {
    const unit = gameState.units.find(u => u.id === payload.unitId);
    if (unit) {
      unit.isAlive = false;
      addChatMessage('系统', `${unit.name} 被击败了`);
    }
  }

  function handleGameOver(payload) {
    const winnerText = payload.winner === gameState.yourTeam ? '胜利！' : '失败...';
    addChatMessage('系统', `游戏结束 - ${winnerText}`);
    alert(`游戏结束 - ${winnerText}`);
  }

  function handleChat(payload) {
    addChatMessage(payload.playerName, payload.text);
  }

  function addChatMessage(playerName, text) {
    const chatLog = document.getElementById('chatLog');
    const msgDiv = document.createElement('div');
    msgDiv.className = 'chat-message';
    msgDiv.innerHTML = `<span class="chat-name">${playerName}:</span> ${text}`;
    chatLog.appendChild(msgDiv);
    chatLog.scrollTop = chatLog.scrollHeight;
  }

  function handleChatKeypress(e) {
    if (e.key === 'Enter') {
      const input = document.getElementById('chatInput');
      const text = input.value.trim();
      if (text && ws && ws.readyState === WebSocket.OPEN) {
        ws.send(MessageCodec.buildClientChat(text));
        input.value = '';
      }
    }
  }

  function handleCanvasClick(e) {
    if (!gameState.isYourTurn) return;
    if (gameState.combatAnimation) return;
    if (gameState._uiLocked) return;

    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    const x = Math.floor((e.clientX - rect.left) * scaleX / TILE_SIZE);
    const y = Math.floor((e.clientY - rect.top) * scaleY / TILE_SIZE);

    if (!gameState.grid) return;
    if (x < 0 || x >= gameState.grid.width || y < 0 || y >= gameState.grid.height) return;

    const clickedUnit = gameState.units.find(u => u.x === x && u.y === y && u.isAlive);

    if (gameState.moveMode && gameState.selectedUnitId) {
      const inRange = gameState.movableRange.some(t => t.x === x && t.y === y);
      if (inRange) {
        const selectedUnit = gameState.units.find(u => u.id === gameState.selectedUnitId);
        if (selectedUnit && selectedUnit.hasMoved) {
          console.warn('[CHEAT BLOCKED] Unit already moved, ignoring move click');
          return;
        }
        const effectiveMove = WeatherSystem ? WeatherSystem.getEffectiveMove(selectedUnit, gameState.currentWeather) : selectedUnit.move;
        const pathResult = GridSystem.findPath(
          _gridToSystemFormat(),
          selectedUnit.x, selectedUnit.y,
          x, y,
          effectiveMove,
          gameState.units.filter(u => u.isAlive),
          selectedUnit.classId
        );
        if (pathResult) {
          const msg = MessageCodec.buildClientMoveUnit(gameState.selectedUnitId, pathResult.path);
          if (_sendLocked(msg, MessageCodec.MSG_TYPE.CLIENT_MOVE_UNIT)) {
            gameState.moveMode = false;
          }
          return;
        }
      }
    }

    if (gameState.actionMode === 'attack' && gameState.selectedUnitId) {
      if (clickedUnit && clickedUnit.team !== gameState.yourTeam) {
        const inRange = gameState.attackRange.some(t => t.x === x && t.y === y);
        if (inRange) {
          const msg = MessageCodec.buildClientAttack(gameState.selectedUnitId, clickedUnit.id);
          if (_sendLocked(msg, MessageCodec.MSG_TYPE.CLIENT_ATTACK)) {
            gameState.actionMode = null;
          }
          return;
        }
      }
    }

    if (gameState.actionMode === 'heal' && gameState.selectedUnitId) {
      if (clickedUnit && clickedUnit.team === gameState.yourTeam && clickedUnit.currentHp < clickedUnit.maxHp) {
        const inRange = gameState.healRange.some(t => t.x === x && t.y === y);
        if (inRange) {
          const msg = MessageCodec.buildClientHeal(gameState.selectedUnitId, clickedUnit.id);
          if (_sendLocked(msg, MessageCodec.MSG_TYPE.CLIENT_HEAL)) {
            gameState.actionMode = null;
          }
          return;
        }
      }
    }

    if (clickedUnit && clickedUnit.team === gameState.yourTeam) {
      if (clickedUnit.hasMoved && clickedUnit.hasActed) {
        addChatMessage('提示', `${clickedUnit.name}本回合已经行动完毕`);
        return;
      }
      if (gameState.selectedUnitId !== clickedUnit.id) {
        const msg = MessageCodec.buildClientSelectUnit(clickedUnit.id);
        _sendLocked(msg, MessageCodec.MSG_TYPE.CLIENT_SELECT_UNIT);
      }
      return;
    }
  }

  function handleCanvasMouseMove(e) {
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    const x = Math.floor((e.clientX - rect.left) * scaleX / TILE_SIZE);
    const y = Math.floor((e.clientY - rect.top) * scaleY / TILE_SIZE);

    gameState.hoveredTile = { x, y };

    if (gameState.grid && x >= 0 && x < gameState.grid.width && y >= 0 && y < gameState.grid.height) {
      const tile = gameState.grid.tiles[y][x];
      const terrain = GridSystem.TERRAIN[tile.terrainId.toUpperCase()] || GridSystem.TERRAIN.PLAIN;
      const terrainInfo = document.getElementById('terrainInfo');

      const unitOnTile = gameState.units.find(u => u.x === x && u.y === y && u.isAlive);
      let classBonusHtml = '';
      if (unitOnTile && GridSystem.getTerrainBonusForClass) {
        const bonus = GridSystem.getTerrainBonusForClass(terrain.id, unitOnTile.classId);
        classBonusHtml = `
          <div style="margin-top: 6px; padding-top: 6px; border-top: 1px solid #0f3460;">
            <strong>${unitOnTile.name}的加成：</strong>
            <div>防御: ${bonus.defBonus > 0 ? '+' : ''}${bonus.defBonus}</div>
            <div>闪避: ${bonus.avoidBonus > 0 ? '+' : ''}${bonus.avoidBonus}</div>
          </div>
        `;
      }

      let weatherEffectHtml = '';
      if (WeatherSystem && unitOnTile) {
        const effects = WeatherSystem.getClassWeatherEffects(unitOnTile.classId, gameState.currentWeather);
        const hasEffect = effects.moveMod !== 0 || effects.hitMod !== 0 || effects.avoidMod !== 0 ||
                          effects.speedMod !== 0 || effects.rangeMod !== 0;
        if (hasEffect) {
          const weather = WeatherSystem.getWeatherById(gameState.currentWeather);
          weatherEffectHtml = `
            <div style="margin-top: 6px; padding-top: 6px; border-top: 1px solid #0f3460;">
              <strong>${weather.icon} ${weather.name}影响：</strong>
              ${effects.moveMod !== 0 ? `<div>移动: ${effects.moveMod > 0 ? '+' : ''}${effects.moveMod}</div>` : ''}
              ${effects.hitMod !== 0 ? `<div>命中: ${effects.hitMod > 0 ? '+' : ''}${effects.hitMod}</div>` : ''}
              ${effects.avoidMod !== 0 ? `<div>闪避: ${effects.avoidMod > 0 ? '+' : ''}${effects.avoidMod}</div>` : ''}
              ${effects.speedMod !== 0 ? `<div>速度: ${effects.speedMod > 0 ? '+' : ''}${effects.speedMod}</div>` : ''}
              ${effects.rangeMod !== 0 ? `<div>射程: ${effects.rangeMod > 0 ? '+' : ''}${effects.rangeMod}</div>` : ''}
            </div>
          `;
        }
      }

      terrainInfo.innerHTML = `
        <div><strong>${terrain.name}</strong></div>
        <div>移动消耗: ${terrain.moveCost}</div>
        <div>防御加成: +${terrain.defBonus}</div>
        <div>闪避加成: +${terrain.avoidBonus}</div>
        ${classBonusHtml}
        ${weatherEffectHtml}
      `;
    }
  }

  function handleRightClick() {
    if (gameState._uiLocked) return;

    if (gameState.moveMode) {
      gameState.moveMode = false;
      gameState.pendingPath = null;
    } else if (gameState.actionMode) {
      gameState.actionMode = null;
    } else if (gameState.selectedUnitId) {
      const msg = MessageCodec.buildClientDeselectUnit();
      _sendLocked(msg, MessageCodec.MSG_TYPE.CLIENT_DESELECT_UNIT);
    }
    updateUI();
  }

  function handleEndTurn() {
    if (!gameState.isYourTurn) return;
    if (gameState._uiLocked) return;

    const msg = MessageCodec.buildClientEndTurn();
    _sendLocked(msg, MessageCodec.MSG_TYPE.CLIENT_END_TURN);
  }

  function handleWait() {
    if (!gameState.selectedUnitId) return;
    if (!gameState.isYourTurn) return;
    if (gameState._uiLocked) return;

    const unit = gameState.units.find(u => u.id === gameState.selectedUnitId);
    if (unit && (unit.hasMoved && unit.hasActed)) {
      console.warn('[CHEAT BLOCKED] Unit already acted, wait ignored');
      return;
    }

    const msg = MessageCodec.buildClientWait(gameState.selectedUnitId);
    _sendLocked(msg, MessageCodec.MSG_TYPE.CLIENT_WAIT);
  }

  function handleAttackMode() {
    if (!gameState.selectedUnitId) return;
    if (!gameState.isYourTurn) return;
    if (gameState._uiLocked) return;

    const unit = gameState.units.find(u => u.id === gameState.selectedUnitId);
    if (!unit || !unit.equippedWeapon || unit.equippedWeapon.isHeal) return;
    if (unit.hasActed) return;

    gameState.actionMode = 'attack';
    recalculateActionRanges();
    updateUI();
  }

  function handleHealMode() {
    if (!gameState.selectedUnitId) return;
    if (!gameState.isYourTurn) return;
    if (gameState._uiLocked) return;

    const unit = gameState.units.find(u => u.id === gameState.selectedUnitId);
    if (!unit) return;
    if (unit.hasActed) return;

    const hasStaff = unit.inventory.some(w => w.isHeal && w.currentUses > 0);
    if (!hasStaff) return;

    gameState.actionMode = 'heal';
    recalculateActionRanges();
    updateUI();
  }

  function handleCancelAction() {
    if (gameState._uiLocked) return;
    gameState.actionMode = null;
    gameState.moveMode = false;
    gameState.pendingPath = null;
    updateUI();
  }

  function recalculateRanges() {
    if (!gameState.selectedUnitId) {
      gameState.movableRange = [];
      gameState.attackRange = [];
      gameState.healRange = [];
      return;
    }

    const unit = gameState.units.find(u => u.id === gameState.selectedUnitId);
    if (!unit) return;

    if (!unit.hasMoved && WeatherSystem) {
      const grid = _gridToSystemFormat();
      const effectiveMove = WeatherSystem.getEffectiveMove(unit, gameState.currentWeather);
      gameState.movableRange = GridSystem.getMovableRange(
        grid, unit.x, unit.y, effectiveMove,
        gameState.units.filter(u => u.isAlive),
        unit.classId
      );
      gameState.moveMode = true;
    } else {
      gameState.movableRange = [];
    }

    recalculateActionRanges();
  }

  function recalculateActionRanges() {
    if (!gameState.selectedUnitId) {
      gameState.attackRange = [];
      gameState.healRange = [];
      return;
    }

    const unit = gameState.units.find(u => u.id === gameState.selectedUnitId);
    if (!unit) return;

    gameState.attackRange = [];
    gameState.healRange = [];

    const rangeMod = WeatherSystem ? WeatherSystem.getRangeModifier(unit.classId, gameState.currentWeather) : 0;

    if (unit.equippedWeapon && !unit.equippedWeapon.isHeal) {
      const effectiveMinRange = Math.max(1, unit.equippedWeapon.minRange + rangeMod);
      const effectiveMaxRange = Math.max(1, unit.equippedWeapon.maxRange + rangeMod);
      gameState.attackRange = GridSystem.getAttackRange(
        _gridToSystemFormat(),
        unit.x, unit.y,
        effectiveMinRange,
        effectiveMaxRange
      );
    }

    const healStaff = unit.inventory.find(w => w.isHeal && w.currentUses > 0);
    if (healStaff) {
      const effectiveMinRange = Math.max(1, healStaff.minRange + rangeMod);
      const effectiveMaxRange = Math.max(1, healStaff.maxRange + rangeMod);
      gameState.healRange = GridSystem.getAttackRange(
        _gridToSystemFormat(),
        unit.x, unit.y,
        effectiveMinRange,
        effectiveMaxRange
      );
    }
  }

  function _gridToSystemFormat() {
    if (!gameState.grid) return { width: 0, height: 0, tiles: [] };

    const tiles = [];
    for (let y = 0; y < gameState.grid.height; y++) {
      const row = [];
      for (let x = 0; x < gameState.grid.width; x++) {
        const tile = gameState.grid.tiles[y][x];
        const terrain = GridSystem.TERRAIN[tile.terrainId.toUpperCase()] || GridSystem.TERRAIN.PLAIN;
        row.push({
          x: x,
          y: y,
          terrain: terrain
        });
      }
      tiles.push(row);
    }
    return {
      width: gameState.grid.width,
      height: gameState.grid.height,
      tiles: tiles
    };
  }

  function updateUI() {
    document.getElementById('turnInfo').textContent =
      `第 ${gameState.turnState?.turnNumber || 1} 回合 - ` +
      `${(gameState.turnState?.currentTeam === 'player') ? '我方' : '敌方'}回合`;

    document.getElementById('teamInfo').textContent =
      `你的阵营: ${gameState.yourTeam === 'player' ? '蓝方' : '红方'}`;

    if (WeatherSystem) {
      const weather = WeatherSystem.getWeatherById(gameState.currentWeather);
      const weatherInfoEl = document.getElementById('weatherInfo');
      weatherInfoEl.textContent = `${weather.icon} 天气：${weather.name} - ${weather.description}`;
      weatherInfoEl.style.color = weather.color;
      weatherInfoEl.style.borderColor = weather.color + '4d';
      weatherInfoEl.style.background = weather.color + '1a';
    }

    const canvasContainer = document.getElementById('canvasContainer');
    if (gameState._uiLocked) {
      canvasContainer.classList.add('ui-locked');
    } else {
      canvasContainer.classList.remove('ui-locked');
    }

    const endBtn = document.getElementById('endTurnBtn');
    endBtn.disabled = !gameState.isYourTurn || gameState._uiLocked;

    const selectedUnit = gameState.units.find(u => u.id === gameState.selectedUnitId);
    const unitPanel = document.getElementById('unitPanel');

    if (selectedUnit) {
      unitPanel.style.display = 'block';
      unitPanel.innerHTML = `
        <h3>${selectedUnit.name}</h3>
        <div class="unit-info">
          <div>职业: ${selectedUnit.className}</div>
          <div>等级: ${selectedUnit.level}</div>
          <div class="hp-bar">
            <div class="hp-bar-fill" style="width: ${(selectedUnit.currentHp / selectedUnit.maxHp) * 100}%"></div>
          </div>
          <div>HP: ${selectedUnit.currentHp} / ${selectedUnit.maxHp}</div>
          <div>攻击: ${selectedUnit.stats.str}</div>
          <div>魔力: ${selectedUnit.stats.mag}</div>
          <div>技巧: ${selectedUnit.stats.skl}</div>
          <div>速度: ${selectedUnit.stats.spd}</div>
          <div>防守: ${selectedUnit.stats.def}</div>
          <div>魔防: ${selectedUnit.stats.res}</div>
          <div>幸运: ${selectedUnit.stats.luk}</div>
          <div>移动: ${selectedUnit.move}</div>
        </div>
        ${selectedUnit.equippedWeapon ? `
          <div class="weapon-info">
            <h4>装备: ${selectedUnit.equippedWeapon.name}</h4>
            <div>威力: ${selectedUnit.equippedWeapon.mt}</div>
            <div>命中: ${selectedUnit.equippedWeapon.hit}</div>
            <div>暴击: ${selectedUnit.equippedWeapon.crit}</div>
            <div>射程: ${selectedUnit.equippedWeapon.minRange}-${selectedUnit.equippedWeapon.maxRange}</div>
          </div>
        ` : ''}
      `;

      const waitBtn = document.getElementById('waitBtn');
      const cancelBtn = document.getElementById('cancelBtn');
      waitBtn.style.display = 'inline-block';
      waitBtn.disabled = gameState._uiLocked || (selectedUnit.hasMoved && selectedUnit.hasActed);
      cancelBtn.style.display = 'inline-block';
      cancelBtn.disabled = gameState._uiLocked;

      const attackBtn = document.getElementById('attackBtn');
      if (selectedUnit.equippedWeapon && !selectedUnit.equippedWeapon.isHeal && !selectedUnit.hasActed) {
        attackBtn.style.display = 'inline-block';
        attackBtn.disabled = gameState._uiLocked || gameState.actionMode === 'attack';
      } else {
        attackBtn.style.display = 'none';
      }

      const healBtn = document.getElementById('healBtn');
      const hasStaff = selectedUnit.inventory.some(w => w.isHeal && w.currentUses > 0);
      if (hasStaff && !selectedUnit.hasActed) {
        healBtn.style.display = 'inline-block';
        healBtn.disabled = gameState._uiLocked || gameState.actionMode === 'heal';
      } else {
        healBtn.style.display = 'none';
      }
    } else {
      unitPanel.style.display = 'none';
      document.getElementById('waitBtn').style.display = 'none';
      document.getElementById('attackBtn').style.display = 'none';
      document.getElementById('healBtn').style.display = 'none';
      document.getElementById('cancelBtn').style.display = 'none';
    }
  }

  function gameLoop() {
    render();
    requestAnimationFrame(gameLoop);
  }

  function render() {
    if (!gameState.grid) {
      ctx.fillStyle = '#222';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = '#fff';
      ctx.font = '20px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('等待游戏开始...', canvas.width / 2, canvas.height / 2);
      return;
    }

    renderTerrain();
    renderRanges();
    renderUnits();
    renderHover();
    renderSelected();
  }

  function renderTerrain() {
    for (let y = 0; y < gameState.grid.height; y++) {
      for (let x = 0; x < gameState.grid.width; x++) {
        const tile = gameState.grid.tiles[y][x];
        const terrain = GridSystem.TERRAIN[tile.terrainId.toUpperCase()] || GridSystem.TERRAIN.PLAIN;

        ctx.fillStyle = terrain.color;
        ctx.fillRect(x * TILE_SIZE, y * TILE_SIZE, TILE_SIZE, TILE_SIZE);

        ctx.strokeStyle = 'rgba(0,0,0,0.15)';
        ctx.lineWidth = 1;
        ctx.strokeRect(x * TILE_SIZE, y * TILE_SIZE, TILE_SIZE, TILE_SIZE);
      }
    }
  }

  function renderRanges() {
    if (gameState.moveMode && gameState.movableRange.length > 0) {
      ctx.fillStyle = 'rgba(100, 180, 255, 0.4)';
      for (const tile of gameState.movableRange) {
        if (tile.x !== undefined && tile.y !== undefined) {
          ctx.fillRect(tile.x * TILE_SIZE, tile.y * TILE_SIZE, TILE_SIZE, TILE_SIZE);
        }
      }
    }

    if (gameState.actionMode === 'attack' && gameState.attackRange.length > 0) {
      ctx.fillStyle = 'rgba(255, 100, 100, 0.4)';
      for (const tile of gameState.attackRange) {
        if (tile.x !== undefined && tile.y !== undefined) {
          ctx.fillRect(tile.x * TILE_SIZE, tile.y * TILE_SIZE, TILE_SIZE, TILE_SIZE);
        }
      }
    }

    if (gameState.actionMode === 'heal' && gameState.healRange.length > 0) {
      ctx.fillStyle = 'rgba(140, 255, 140, 0.4)';
      for (const tile of gameState.healRange) {
        if (tile.x !== undefined && tile.y !== undefined) {
          ctx.fillRect(tile.x * TILE_SIZE, tile.y * TILE_SIZE, TILE_SIZE, TILE_SIZE);
        }
      }
    }
  }

  function renderUnits() {
    for (const unit of gameState.units) {
      if (!unit.isAlive) continue;

      const px = unit.x * TILE_SIZE;
      const py = unit.y * TILE_SIZE;

      ctx.fillStyle = unit.color;
      ctx.beginPath();
      ctx.arc(px + TILE_SIZE / 2, py + TILE_SIZE / 2, TILE_SIZE * 0.35, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = unit.team === 'player' ? '#1565c0' : '#c62828';
      ctx.lineWidth = 3;
      ctx.stroke();

      const hpPercent = unit.currentHp / unit.maxHp;
      const hpBarWidth = TILE_SIZE * 0.7;
      const hpBarHeight = 6;
      const hpX = px + (TILE_SIZE - hpBarWidth) / 2;
      const hpY = py + TILE_SIZE - 10;

      ctx.fillStyle = '#333';
      ctx.fillRect(hpX, hpY, hpBarWidth, hpBarHeight);

      ctx.fillStyle = hpPercent > 0.5 ? '#4caf50' : hpPercent > 0.25 ? '#ff9800' : '#f44336';
      ctx.fillRect(hpX, hpY, hpBarWidth * hpPercent, hpBarHeight);

      if (unit.hasActed) {
        ctx.fillStyle = 'rgba(0,0,0,0.4)';
        ctx.beginPath();
        ctx.arc(px + TILE_SIZE / 2, py + TILE_SIZE / 2, TILE_SIZE * 0.35, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  function renderHover() {
    if (!gameState.hoveredTile) return;
    const { x, y } = gameState.hoveredTile;

    if (x < 0 || x >= gameState.grid.width || y < 0 || y >= gameState.grid.height) return;

    ctx.strokeStyle = 'rgba(255,255,255,0.7)';
    ctx.lineWidth = 2;
    ctx.strokeRect(x * TILE_SIZE + 1, y * TILE_SIZE + 1, TILE_SIZE - 2, TILE_SIZE - 2);
  }

  function renderSelected() {
    if (!gameState.selectedUnitId) return;

    const unit = gameState.units.find(u => u.id === gameState.selectedUnitId);
    if (!unit || !unit.isAlive) return;

    const px = unit.x * TILE_SIZE;
    const py = unit.y * TILE_SIZE;

    ctx.strokeStyle = '#ffeb3b';
    ctx.lineWidth = 3;
    ctx.setLineDash([5, 3]);
    ctx.strokeRect(px + 2, py + 2, TILE_SIZE - 4, TILE_SIZE - 4);
    ctx.setLineDash([]);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  window._gameState = gameState;
})();
