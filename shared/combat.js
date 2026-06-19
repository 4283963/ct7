(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./grid'), require('./weather'));
  } else {
    root.CombatSystem = factory(root.GridSystem, root.WeatherSystem);
  }
}(typeof self !== 'undefined' ? self : this, function (GridSystem, WeatherSystem) {

  const UNIT_CLASSES = {
    LORD: {
      id: 'lord',
      name: '领主',
      baseStats: { hp: 30, str: 8, mag: 5, skl: 7, spd: 7, def: 6, res: 4, luk: 5 },
      move: 5,
      promotion: null,
      weaponTypes: ['sword'],
      color: '#ffd54f'
    },
    KNIGHT: {
      id: 'knight',
      name: '骑士',
      baseStats: { hp: 28, str: 9, mag: 2, skl: 5, spd: 4, def: 9, res: 2, luk: 3 },
      move: 4,
      promotion: 'paladin',
      weaponTypes: ['sword', 'lance'],
      color: '#90a4ae'
    },
    ARCHER: {
      id: 'archer',
      name: '弓箭手',
      baseStats: { hp: 24, str: 7, mag: 3, skl: 9, spd: 6, def: 4, res: 3, luk: 6 },
      move: 5,
      promotion: 'sniper',
      weaponTypes: ['bow'],
      color: '#66bb6a'
    },
    MAGE: {
      id: 'mage',
      name: '法师',
      baseStats: { hp: 20, str: 2, mag: 10, skl: 6, spd: 5, def: 3, res: 7, luk: 4 },
      move: 4,
      promotion: 'sage',
      weaponTypes: ['tome'],
      color: '#ab47bc'
    },
    HEALER: {
      id: 'healer',
      name: '修女',
      baseStats: { hp: 22, str: 1, mag: 8, skl: 5, spd: 4, def: 2, res: 9, luk: 7 },
      move: 5,
      promotion: 'bishop',
      weaponTypes: ['staff'],
      color: '#fff176'
    },
    MERCENARY: {
      id: 'mercenary',
      name: '佣兵',
      baseStats: { hp: 26, str: 8, mag: 3, skl: 8, spd: 8, def: 5, res: 3, luk: 5 },
      move: 5,
      promotion: 'hero',
      weaponTypes: ['sword'],
      color: '#ff7043'
    }
  };

  const WEAPONS = {
    IRON_SWORD: {
      id: 'iron_sword',
      name: '铁剑',
      type: 'sword',
      mt: 5,
      hit: 90,
      crit: 0,
      minRange: 1,
      maxRange: 1,
      uses: 45,
      weight: 5
    },
    STEEL_SWORD: {
      id: 'steel_sword',
      name: '钢剑',
      type: 'sword',
      mt: 8,
      hit: 75,
      crit: 0,
      minRange: 1,
      maxRange: 1,
      uses: 30,
      weight: 10
    },
    SILVER_SWORD: {
      id: 'silver_sword',
      name: '银剑',
      type: 'sword',
      mt: 12,
      hit: 85,
      crit: 5,
      minRange: 1,
      maxRange: 1,
      uses: 25,
      weight: 8
    },
    IRON_LANCE: {
      id: 'iron_lance',
      name: '铁枪',
      type: 'lance',
      mt: 6,
      hit: 80,
      crit: 0,
      minRange: 1,
      maxRange: 1,
      uses: 40,
      weight: 7
    },
    IRON_BOW: {
      id: 'iron_bow',
      name: '铁弓',
      type: 'bow',
      mt: 5,
      hit: 85,
      crit: 0,
      minRange: 2,
      maxRange: 3,
      uses: 40,
      weight: 5
    },
    FIRE_TOME: {
      id: 'fire_tome',
      name: '火炎魔法',
      type: 'tome',
      mt: 6,
      hit: 85,
      crit: 0,
      minRange: 1,
      maxRange: 2,
      uses: 30,
      weight: 4
    },
    THUNDER_TOME: {
      id: 'thunder_tome',
      name: '雷暴魔法',
      type: 'tome',
      mt: 8,
      hit: 75,
      crit: 5,
      minRange: 1,
      maxRange: 2,
      uses: 25,
      weight: 6
    },
    HEAL_STAFF: {
      id: 'heal_staff',
      name: '治疗杖',
      type: 'staff',
      mt: 10,
      hit: 100,
      crit: 0,
      minRange: 1,
      maxRange: 1,
      uses: 20,
      weight: 3,
      isHeal: true
    },
    PHYSIC_STAFF: {
      id: 'physic_staff',
      name: '远愈杖',
      type: 'staff',
      mt: 8,
      hit: 100,
      crit: 0,
      minRange: 2,
      maxRange: 5,
      uses: 15,
      weight: 5,
      isHeal: true
    }
  };

  const WEAPON_TRIANGLE = {
    sword: { strong: 'lance', weak: 'axe' },
    lance: { strong: 'axe', weak: 'sword' },
    axe: { strong: 'sword', weak: 'lance' },
    tome: { strong: null, weak: null },
    bow: { strong: null, weak: null },
    staff: { strong: null, weak: null }
  };

  let _unitIdCounter = 0;

  function nextUnitId() {
    _unitIdCounter++;
    return `unit_${_unitIdCounter}`;
  }

  function createUnit(classId, team, level, x, y, name) {
    const unitClass = UNIT_CLASSES[classId.toUpperCase()];
    if (!unitClass) {
      throw new Error(`Unknown unit class: ${classId}`);
    }

    const stats = {};
    for (const stat in unitClass.baseStats) {
      stats[stat] = unitClass.baseStats[stat] + Math.floor((level - 1) * 1.5);
    }

    const unit = {
      id: nextUnitId(),
      name: name || unitClass.name,
      classId: unitClass.id,
      className: unitClass.name,
      team: team,
      level: level || 1,
      x: x,
      y: y,
      stats: stats,
      maxHp: stats.hp,
      currentHp: stats.hp,
      move: unitClass.move,
      weaponTypes: unitClass.weaponTypes.slice(),
      color: unitClass.color,
      inventory: [],
      equippedWeapon: null,
      hasMoved: false,
      hasActed: false,
      isAlive: true
    };

    return unit;
  }

  function addWeaponToUnit(unit, weaponId) {
    const weaponData = WEAPONS[weaponId.toUpperCase()];
    if (!weaponData) return false;
    if (unit.inventory.length >= 5) return false;
    if (!unit.weaponTypes.includes(weaponData.type)) return false;

    const weaponInstance = {
      ...weaponData,
      currentUses: weaponData.uses
    };

    unit.inventory.push(weaponInstance);
    if (!unit.equippedWeapon && !weaponData.isHeal) {
      unit.equippedWeapon = weaponInstance;
    }
    return true;
  }

  function equipWeapon(unit, weaponIndex) {
    if (weaponIndex < 0 || weaponIndex >= unit.inventory.length) return false;
    const weapon = unit.inventory[weaponIndex];
    if (weapon.isHeal) return false;
    unit.equippedWeapon = weapon;
    return true;
  }

  function getEffectiveAttack(unit, isMagic) {
    if (!unit.equippedWeapon) return 0;
    const stat = isMagic ? unit.stats.mag : unit.stats.str;
    return stat + unit.equippedWeapon.mt;
  }

  function getEffectiveDefense(defender, isMagic, terrain, weatherId) {
    const stat = isMagic ? defender.stats.res : defender.stats.def;
    let bonus = 0;
    if (terrain && GridSystem && GridSystem.getEffectiveDefBonus) {
      bonus = GridSystem.getEffectiveDefBonus(terrain, defender.classId, isMagic);
    } else if (terrain && terrain.defBonus && !isMagic) {
      bonus = terrain.defBonus;
    }
    return stat + bonus;
  }

  function getWeaponTriangleBonus(attackerWeapon, defenderWeapon) {
    if (!attackerWeapon || !defenderWeapon) return { mt: 0, hit: 0 };
    const attackerType = attackerWeapon.type;
    const defenderType = defenderWeapon.type;
    const triangle = WEAPON_TRIANGLE[attackerType];
    if (!triangle) return { mt: 0, hit: 0 };

    if (triangle.strong === defenderType) {
      return { mt: 1, hit: 15 };
    }
    if (triangle.weak === defenderType) {
      return { mt: -1, hit: -15 };
    }
    return { mt: 0, hit: 0 };
  }

  function getHitRate(attacker, defender, terrain, weatherId) {
    if (!attacker.equippedWeapon) return 0;
    const weapon = attacker.equippedWeapon;
    let hit = weapon.hit;
    hit += (attacker.stats.skl * 2) + (attacker.stats.luk * 0.5);
    hit -= (defender.stats.spd * 2) + (defender.stats.luk * 1);

    if (terrain) {
      let avoidBonus = 0;
      if (GridSystem && GridSystem.getEffectiveAvoidBonus) {
        avoidBonus = GridSystem.getEffectiveAvoidBonus(terrain, defender.classId);
      } else if (terrain.avoidBonus) {
        avoidBonus = terrain.avoidBonus;
      }
      hit -= avoidBonus;
    }

    if (weatherId && WeatherSystem) {
      const attackerHitMod = WeatherSystem.getHitModifier(attacker.classId, weatherId);
      const defenderAvoidMod = WeatherSystem.getAvoidModifier(defender.classId, weatherId);
      hit += attackerHitMod;
      hit -= defenderAvoidMod;
    }

    const defenderWeapon = defender.equippedWeapon;
    const wtBonus = getWeaponTriangleBonus(weapon, defenderWeapon);
    hit += wtBonus.hit;
    return Math.max(0, Math.min(100, Math.floor(hit)));
  }

  function getCritRate(attacker, defender) {
    if (!attacker.equippedWeapon) return 0;
    const crit = attacker.equippedWeapon.crit
      + Math.floor(attacker.stats.skl / 2)
      - defender.stats.luk;
    return Math.max(0, Math.min(100, crit));
  }

  function calculateBaseDamage(attacker, defender, isMagic, terrain, weatherId) {
    const attack = getEffectiveAttack(attacker, isMagic);
    const defense = getEffectiveDefense(defender, isMagic, terrain, weatherId);
    const weapon = attacker.equippedWeapon;
    const defenderWeapon = defender.equippedWeapon;
    const wtBonus = getWeaponTriangleBonus(weapon, defenderWeapon);

    let damage = attack - defense + wtBonus.mt;

    let atkSpd = attacker.stats.spd;
    let defSpd = defender.stats.spd;
    if (weatherId && WeatherSystem) {
      atkSpd += WeatherSystem.getSpeedModifier(attacker.classId, weatherId);
      defSpd += WeatherSystem.getSpeedModifier(defender.classId, weatherId);
    }

    const attackerWt = weapon ? weapon.weight : 0;
    const defenderWt = defenderWeapon ? defenderWeapon.weight : 0;
    const atkSpeedDiff = (atkSpd - attackerWt) - (defSpd - defenderWt);

    return {
      damage: Math.max(0, Math.floor(damage)),
      attackSpeedDiff: atkSpeedDiff,
      canDouble: atkSpeedDiff >= 4
    };
  }

  function resolveHit(hitRate, rng) {
    const roll = rng ? rng() : Math.random() * 100;
    return roll < hitRate;
  }

  function resolveCrit(critRate, rng) {
    const roll = rng ? rng() : Math.random() * 100;
    return roll < critRate;
  }

  function simulateCombat(attacker, defender, defenderTerrain, rng, weatherId) {
    const results = [];
    const attackerCopy = JSON.parse(JSON.stringify(attacker));
    const defenderCopy = JSON.parse(JSON.stringify(defender));

    if (!attackerCopy.equippedWeapon || attackerCopy.equippedWeapon.isHeal) {
      return {
        attacker: attackerCopy,
        defender: defenderCopy,
        rounds: results,
        canCounter: false
      };
    }

    const isMagic = attackerCopy.equippedWeapon.type === 'tome';

    const firstHit = _performAttack(attackerCopy, defenderCopy, defenderTerrain, isMagic, rng, weatherId);
    results.push({ attacker: true, ...firstHit });
    defenderCopy.currentHp = Math.max(0, defenderCopy.currentHp - firstHit.totalDamage);

    let canCounter = defenderCopy.currentHp > 0;
    const counterIsMagic = defenderCopy.equippedWeapon && defenderCopy.equippedWeapon.type === 'tome';
    const counterInRange = defenderCopy.equippedWeapon &&
      Math.abs(attacker.x - defender.x) + Math.abs(attacker.y - defender.y) >= defenderCopy.equippedWeapon.minRange &&
      Math.abs(attacker.x - defender.x) + Math.abs(attacker.y - defender.y) <= defenderCopy.equippedWeapon.maxRange;

    canCounter = canCounter && counterInRange && !defenderCopy.equippedWeapon.isHeal;

    if (canCounter) {
      const counterHit = _performAttack(defenderCopy, attackerCopy, null, counterIsMagic, rng, weatherId);
      results.push({ attacker: false, ...counterHit });
      attackerCopy.currentHp = Math.max(0, attackerCopy.currentHp - counterHit.totalDamage);

      const counterDouble = counterHit.canDouble && attackerCopy.currentHp > 0;
      if (counterDouble) {
        const counterHit2 = _performAttack(defenderCopy, attackerCopy, null, counterIsMagic, rng, weatherId);
        results.push({ attacker: false, followUp: true, ...counterHit2 });
        attackerCopy.currentHp = Math.max(0, attackerCopy.currentHp - counterHit2.totalDamage);
      }
    }

    const followUp = firstHit.canDouble && defenderCopy.currentHp > 0;
    if (followUp) {
      const secondHit = _performAttack(attackerCopy, defenderCopy, defenderTerrain, isMagic, rng, weatherId);
      results.push({ attacker: true, followUp: true, ...secondHit });
      defenderCopy.currentHp = Math.max(0, defenderCopy.currentHp - secondHit.totalDamage);
    }

    return {
      attacker: attackerCopy,
      defender: defenderCopy,
      rounds: results,
      canCounter: canCounter
    };
  }

  function _performAttack(attacker, defender, defenderTerrain, isMagic, rng, weatherId) {
    const hitRate = getHitRate(attacker, defender, defenderTerrain, weatherId);
    const critRate = getCritRate(attacker, defender);
    const baseCalc = calculateBaseDamage(attacker, defender, isMagic, defenderTerrain, weatherId);

    const hit = resolveHit(hitRate, rng);
    let damage = 0;
    let crit = false;

    if (hit) {
      crit = resolveCrit(critRate, rng);
      damage = baseCalc.damage * (crit ? 3 : 1);
    }

    return {
      hit: hit,
      crit: crit,
      damage: baseCalc.damage,
      totalDamage: damage,
      hitRate: hitRate,
      critRate: critRate,
      canDouble: baseCalc.canDouble
    };
  }

  function calculateHeal(healer, target, staffWeapon) {
    if (!staffWeapon || !staffWeapon.isHeal) return 0;
    const healAmount = staffWeapon.mt + healer.stats.mag;
    const missingHp = target.maxHp - target.currentHp;
    return Math.min(healAmount, missingHp);
  }

  function applyDamage(unit, damage) {
    unit.currentHp = Math.max(0, unit.currentHp - damage);
    if (unit.currentHp <= 0) {
      unit.isAlive = false;
    }
    return unit.currentHp;
  }

  function healUnit(unit, amount) {
    unit.currentHp = Math.min(unit.maxHp, unit.currentHp + amount);
    return unit.currentHp;
  }

  function resetUnitTurn(unit) {
    unit.hasMoved = false;
    unit.hasActed = false;
  }

  function canUnitMove(unit) {
    return unit.isAlive && !unit.hasMoved;
  }

  function canUnitAct(unit) {
    return unit.isAlive && !unit.hasActed;
  }

  return {
    UNIT_CLASSES,
    WEAPONS,
    WEAPON_TRIANGLE,
    createUnit,
    addWeaponToUnit,
    equipWeapon,
    getEffectiveAttack,
    getEffectiveDefense,
    getWeaponTriangleBonus,
    getHitRate,
    getCritRate,
    calculateBaseDamage,
    resolveHit,
    resolveCrit,
    simulateCombat,
    calculateHeal,
    applyDamage,
    healUnit,
    resetUnitTurn,
    canUnitMove,
    canUnitAct
  };
}));
