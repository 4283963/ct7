(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.WeatherSystem = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {

  const WEATHER_TYPES = {
    SUNNY: {
      id: 'sunny',
      name: '晴天',
      icon: '☀️',
      description: '天气晴朗，无特殊效果',
      color: '#ffd54f'
    },
    RAINY: {
      id: 'rainy',
      name: '下雨',
      icon: '🌧️',
      description: '骑兵移动-2，所有单位命中率-10',
      color: '#64b5f6'
    },
    WINDY: {
      id: 'windy',
      name: '刮风',
      icon: '💨',
      description: '弓箭手命中率-15，所有单位闪避-5',
      color: '#81c784'
    },
    FOGGY: {
      id: 'foggy',
      name: '雾天',
      icon: '🌫️',
      description: '所有单位命中率-15，攻击射程-1',
      color: '#90a4ae'
    },
    SNOWY: {
      id: 'snowy',
      name: '雪天',
      icon: '❄️',
      description: '所有单位移动-1，速度-2',
      color: '#e1f5fe'
    }
  };

  const WEATHER_CYCLE = [
    'sunny', 'sunny', 'sunny',
    'rainy', 'rainy',
    'windy', 'windy',
    'foggy',
    'snowy'
  ];

  const WEATHER_CHANGE_INTERVAL = 3;

  function getWeatherById(id) {
    const key = id.toUpperCase();
    return WEATHER_TYPES[key] || WEATHER_TYPES.SUNNY;
  }

  function getNextWeather(turnNumber) {
    const cycleIndex = Math.floor((turnNumber - 1) / WEATHER_CHANGE_INTERVAL) % WEATHER_CYCLE.length;
    const weatherId = WEATHER_CYCLE[cycleIndex];
    return getWeatherById(weatherId);
  }

  function shouldWeatherChange(turnNumber) {
    return (turnNumber - 1) % WEATHER_CHANGE_INTERVAL === 0;
  }

  function getMoveModifier(unitClassId, weatherId) {
    const weather = getWeatherById(weatherId);
    let modifier = 0;

    if (weather.id === 'rainy' && unitClassId === 'knight') {
      modifier -= 2;
    }
    if (weather.id === 'snowy') {
      modifier -= 1;
    }

    return modifier;
  }

  function getHitModifier(unitClassId, weatherId) {
    const weather = getWeatherById(weatherId);
    let modifier = 0;

    if (weather.id === 'rainy') {
      modifier -= 10;
    }
    if (weather.id === 'windy' && unitClassId === 'archer') {
      modifier -= 15;
    }
    if (weather.id === 'foggy') {
      modifier -= 15;
    }

    return modifier;
  }

  function getAvoidModifier(unitClassId, weatherId) {
    const weather = getWeatherById(weatherId);
    let modifier = 0;

    if (weather.id === 'windy') {
      modifier -= 5;
    }

    return modifier;
  }

  function getSpeedModifier(unitClassId, weatherId) {
    const weather = getWeatherById(weatherId);
    let modifier = 0;

    if (weather.id === 'snowy') {
      modifier -= 2;
    }

    return modifier;
  }

  function getRangeModifier(unitClassId, weatherId) {
    const weather = getWeatherById(weatherId);
    let modifier = 0;

    if (weather.id === 'foggy') {
      modifier -= 1;
    }

    return modifier;
  }

  function getEffectiveMove(unit, weatherId) {
    if (!unit || !unit.move) return 0;
    const baseMove = unit.move;
    const modifier = getMoveModifier(unit.classId, weatherId);
    return Math.max(1, baseMove + modifier);
  }

  function getWeatherEffectSummary(weatherId) {
    const weather = getWeatherById(weatherId);
    return {
      weather: weather,
      effects: [
        { type: 'move', description: '移动力', modifier: getMoveModifier('*', weatherId) },
        { type: 'hit', description: '命中率', modifier: getHitModifier('*', weatherId) },
        { type: 'avoid', description: '闪避率', modifier: getAvoidModifier('*', weatherId) },
        { type: 'speed', description: '速度', modifier: getSpeedModifier('*', weatherId) },
        { type: 'range', description: '射程', modifier: getRangeModifier('*', weatherId) }
      ]
    };
  }

  function getClassWeatherEffects(unitClassId, weatherId) {
    return {
      moveMod: getMoveModifier(unitClassId, weatherId),
      hitMod: getHitModifier(unitClassId, weatherId),
      avoidMod: getAvoidModifier(unitClassId, weatherId),
      speedMod: getSpeedModifier(unitClassId, weatherId),
      rangeMod: getRangeModifier(unitClassId, weatherId)
    };
  }

  return {
    WEATHER_TYPES,
    WEATHER_CHANGE_INTERVAL,
    getWeatherById,
    getNextWeather,
    shouldWeatherChange,
    getMoveModifier,
    getHitModifier,
    getAvoidModifier,
    getSpeedModifier,
    getRangeModifier,
    getEffectiveMove,
    getWeatherEffectSummary,
    getClassWeatherEffects
  };
}));
