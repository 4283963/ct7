(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./weather'));
  } else {
    root.TurnState = factory(root.WeatherSystem);
  }
}(typeof self !== 'undefined' ? self : this, function (WeatherSystem) {

  const PHASE = {
    PLAYER_TURN_START: 'player_turn_start',
    PLAYER_SELECT_UNIT: 'player_select_unit',
    PLAYER_UNIT_SELECTED: 'player_unit_selected',
    PLAYER_MOVING: 'player_moving',
    PLAYER_ACTION: 'player_action',
    PLAYER_ACTION_RESOLVING: 'player_action_resolving',
    ENEMY_TURN_START: 'enemy_turn_start',
    ENEMY_ACTING: 'enemy_acting',
    GAME_OVER: 'game_over'
  };

  const ACTION_TYPE = {
    MOVE: 'move',
    ATTACK: 'attack',
    HEAL: 'heal',
    WAIT: 'wait',
    END_TURN: 'end_turn'
  };

  function createTurnState(playerTeamId, enemyTeamId) {
    const initialWeather = WeatherSystem ? WeatherSystem.getNextWeather(1).id : 'sunny';
    return {
      phase: PHASE.PLAYER_TURN_START,
      currentTeam: playerTeamId,
      turnNumber: 1,
      selectedUnitId: null,
      pendingMove: null,
      pendingAction: null,
      playerTeamId: playerTeamId,
      enemyTeamId: enemyTeamId,
      actionLog: [],
      winner: null,
      weather: initialWeather,
      lastWeatherChange: 1
    };
  }

  function getPhase(state) {
    return state.phase;
  }

  function isPlayerTurn(state) {
    return state.currentTeam === state.playerTeamId;
  }

  function canSelectUnit(state, unit) {
    if (!state || !unit) return false;
    if (unit.team !== state.currentTeam) return false;
    if (!unit.isAlive) return false;
    if (unit.hasActed && unit.hasMoved) return false;

    const selectablePhases = [
      PHASE.PLAYER_SELECT_UNIT,
      PHASE.PLAYER_UNIT_SELECTED
    ];
    return selectablePhases.includes(state.phase);
  }

  function selectUnit(state, unit) {
    if (!canSelectUnit(state, unit)) return null;

    const newState = { ...state };
    newState.selectedUnitId = unit.id;
    newState.phase = PHASE.PLAYER_UNIT_SELECTED;
    newState.pendingMove = null;
    newState.pendingAction = null;

    return newState;
  }

  function deselectUnit(state) {
    const newState = { ...state };
    newState.selectedUnitId = null;
    newState.pendingMove = null;
    newState.pendingAction = null;

    if (state.phase === PHASE.PLAYER_UNIT_SELECTED ||
        state.phase === PHASE.PLAYER_MOVING ||
        state.phase === PHASE.PLAYER_ACTION) {
      newState.phase = PHASE.PLAYER_SELECT_UNIT;
    }

    return newState;
  }

  function canMoveUnit(state, unit) {
    if (!state || !unit) return false;
    if (state.phase !== PHASE.PLAYER_UNIT_SELECTED &&
        state.phase !== PHASE.PLAYER_MOVING) return false;
    if (unit.team !== state.currentTeam) return false;
    if (!unit.isAlive) return false;
    if (unit.hasMoved) return false;
    if (state.selectedUnitId !== unit.id) return false;
    return true;
  }

  function setPendingMove(state, path) {
    if (state.phase !== PHASE.PLAYER_UNIT_SELECTED &&
        state.phase !== PHASE.PLAYER_MOVING) return null;
    if (!path || path.length === 0) return null;

    const newState = { ...state };
    newState.pendingMove = path;
    newState.phase = PHASE.PLAYER_MOVING;
    return newState;
  }

  function confirmMove(state) {
    if (state.phase !== PHASE.PLAYER_MOVING) return null;
    if (!state.pendingMove) return null;

    const newState = { ...state };
    newState.phase = PHASE.PLAYER_ACTION;
    return newState;
  }

  function canPerformAction(state, unit, actionType) {
    if (!state || !unit) return false;
    if (state.phase !== PHASE.PLAYER_ACTION) return false;
    if (unit.team !== state.currentTeam) return false;
    if (!unit.isAlive) return false;
    if (unit.hasActed) return false;
    if (state.selectedUnitId !== unit.id) return false;

    const validActions = [
      ACTION_TYPE.ATTACK,
      ACTION_TYPE.HEAL,
      ACTION_TYPE.WAIT
    ];
    return validActions.includes(actionType);
  }

  function setPendingAction(state, actionType, targetUnitId, targetX, targetY) {
    if (state.phase !== PHASE.PLAYER_ACTION) return null;

    const newState = { ...state };
    newState.pendingAction = {
      type: actionType,
      targetUnitId: targetUnitId || null,
      targetX: targetX,
      targetY: targetY
    };
    return newState;
  }

  function executeAction(state) {
    if (state.phase !== PHASE.PLAYER_ACTION) return null;
    if (!state.pendingAction) return null;

    const newState = { ...state };
    newState.phase = PHASE.PLAYER_ACTION_RESOLVING;
    return newState;
  }

  function finishUnitAction(state) {
    if (state.phase !== PHASE.PLAYER_ACTION_RESOLVING) return null;

    const newState = { ...state };
    newState.selectedUnitId = null;
    newState.pendingMove = null;
    newState.pendingAction = null;
    newState.phase = PHASE.PLAYER_SELECT_UNIT;
    return newState;
  }

  function forceFinishUnit(state) {
    const allowedPhases = [
      PHASE.PLAYER_UNIT_SELECTED,
      PHASE.PLAYER_MOVING,
      PHASE.PLAYER_ACTION,
      PHASE.PLAYER_ACTION_RESOLVING
    ];
    if (!allowedPhases.includes(state.phase)) return null;

    const newState = { ...state };
    newState.selectedUnitId = null;
    newState.pendingMove = null;
    newState.pendingAction = null;
    newState.phase = PHASE.PLAYER_SELECT_UNIT;
    return newState;
  }

  function startPlayerTurn(state) {
    const newState = { ...state };
    newState.phase = PHASE.PLAYER_TURN_START;
    newState.currentTeam = state.playerTeamId;
    newState.selectedUnitId = null;
    newState.pendingMove = null;
    newState.pendingAction = null;
    return newState;
  }

  function beginPlayerSelection(state) {
    if (state.phase !== PHASE.PLAYER_TURN_START) return null;
    const newState = { ...state };
    newState.phase = PHASE.PLAYER_SELECT_UNIT;
    return newState;
  }

  function endPlayerTurn(state) {
    if (state.phase !== PHASE.PLAYER_SELECT_UNIT &&
        state.phase !== PHASE.PLAYER_UNIT_SELECTED) return null;

    const newState = { ...state };
    newState.phase = PHASE.ENEMY_TURN_START;
    newState.currentTeam = state.enemyTeamId;
    newState.selectedUnitId = null;
    newState.pendingMove = null;
    newState.pendingAction = null;
    return newState;
  }

  function startEnemyTurn(state) {
    const newState = { ...state };
    newState.phase = PHASE.ENEMY_ACTING;
    return newState;
  }

  function endEnemyTurn(state) {
    if (state.phase !== PHASE.ENEMY_ACTING) return null;

    const newState = { ...state };
    newState.turnNumber += 1;
    newState.phase = PHASE.PLAYER_TURN_START;
    newState.currentTeam = state.playerTeamId;
    newState.selectedUnitId = null;
    newState.pendingMove = null;
    newState.pendingAction = null;

    if (WeatherSystem && WeatherSystem.shouldWeatherChange(newState.turnNumber)) {
      const newWeather = WeatherSystem.getNextWeather(newState.turnNumber);
      newState.weather = newWeather.id;
      newState.lastWeatherChange = newState.turnNumber;
      newState.actionLog = newState.actionLog.concat([{
        turn: newState.turnNumber,
        type: 'weather_change',
        weather: newWeather.id,
        message: `天气变化：${newWeather.name} - ${newWeather.description}`
      }]);
    }

    return newState;
  }

  function getCurrentWeather(state) {
    return state ? state.weather : 'sunny';
  }

  function checkGameOver(units) {
    const playerAlive = units.filter(u => u.team === 'player' && u.isAlive);
    const enemyAlive = units.filter(u => u.team === 'enemy' && u.isAlive);

    if (playerAlive.length === 0) return 'enemy';
    if (enemyAlive.length === 0) return 'player';
    return null;
  }

  function setGameOver(state, winner) {
    const newState = { ...state };
    newState.phase = PHASE.GAME_OVER;
    newState.winner = winner;
    return newState;
  }

  function addLogEntry(state, entry) {
    const newState = { ...state };
    newState.actionLog = state.actionLog.concat([{
      turn: state.turnNumber,
      team: state.currentTeam,
      ...entry
    }]);
    return newState;
  }

  return {
    PHASE,
    ACTION_TYPE,
    createTurnState,
    getPhase,
    isPlayerTurn,
    canSelectUnit,
    selectUnit,
    deselectUnit,
    canMoveUnit,
    setPendingMove,
    confirmMove,
    canPerformAction,
    setPendingAction,
    executeAction,
    finishUnitAction,
    forceFinishUnit,
    startPlayerTurn,
    beginPlayerSelection,
    endPlayerTurn,
    startEnemyTurn,
    endEnemyTurn,
    checkGameOver,
    setGameOver,
    addLogEntry,
    getCurrentWeather
  };
}));
