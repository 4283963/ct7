(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.GridSystem = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {

  const TERRAIN = {
    PLAIN: { id: 'plain', name: '平原', moveCost: 1, defBonus: 0, avoidBonus: 0, color: '#7cb342' },
    FOREST: { id: 'forest', name: '森林', moveCost: 2, defBonus: 1, avoidBonus: 20, color: '#2e7d32' },
    MOUNTAIN: { id: 'mountain', name: '山地', moveCost: 3, defBonus: 2, avoidBonus: 30, color: '#8d6e63' },
    WATER: { id: 'water', name: '水域', moveCost: 99, defBonus: 0, avoidBonus: 0, color: '#42a5f5' },
    FORT: { id: 'fort', name: '堡垒', moveCost: 1, defBonus: 3, avoidBonus: 20, color: '#bcaaa4' }
  };

  const TERRAIN_CLASS_ADAPTATION = {
    plain: {
      lord: { defBonus: 0, avoidBonus: 0, moveCost: 1 },
      knight: { defBonus: 0, avoidBonus: 0, moveCost: 1 },
      archer: { defBonus: 0, avoidBonus: 0, moveCost: 1 },
      mage: { defBonus: 0, avoidBonus: 0, moveCost: 1 },
      healer: { defBonus: 0, avoidBonus: 0, moveCost: 1 },
      mercenary: { defBonus: 0, avoidBonus: 0, moveCost: 1 }
    },
    forest: {
      lord: { defBonus: 1, avoidBonus: 10, moveCost: 2 },
      knight: { defBonus: 1, avoidBonus: 10, moveCost: 3 },
      archer: { defBonus: 2, avoidBonus: 30, moveCost: 2 },
      mage: { defBonus: 1, avoidBonus: 15, moveCost: 2 },
      healer: { defBonus: 1, avoidBonus: 15, moveCost: 2 },
      mercenary: { defBonus: 2, avoidBonus: 25, moveCost: 2 }
    },
    mountain: {
      lord: { defBonus: 3, avoidBonus: 20, moveCost: 3 },
      knight: { defBonus: 2, avoidBonus: 15, moveCost: 5 },
      archer: { defBonus: 4, avoidBonus: 40, moveCost: 3 },
      mage: { defBonus: 2, avoidBonus: 20, moveCost: 3 },
      healer: { defBonus: 2, avoidBonus: 20, moveCost: 3 },
      mercenary: { defBonus: 3, avoidBonus: 30, moveCost: 3 }
    },
    water: {
      lord: { defBonus: 0, avoidBonus: 0, moveCost: 99 },
      knight: { defBonus: 0, avoidBonus: 0, moveCost: 99 },
      archer: { defBonus: 0, avoidBonus: 0, moveCost: 99 },
      mage: { defBonus: 0, avoidBonus: 0, moveCost: 99 },
      healer: { defBonus: 0, avoidBonus: 0, moveCost: 99 },
      mercenary: { defBonus: 0, avoidBonus: 0, moveCost: 99 }
    },
    fort: {
      lord: { defBonus: 4, avoidBonus: 25, moveCost: 1 },
      knight: { defBonus: 5, avoidBonus: 20, moveCost: 1 },
      archer: { defBonus: 3, avoidBonus: 30, moveCost: 1 },
      mage: { defBonus: 3, avoidBonus: 20, moveCost: 1 },
      healer: { defBonus: 3, avoidBonus: 20, moveCost: 1 },
      mercenary: { defBonus: 4, avoidBonus: 25, moveCost: 1 }
    }
  };

  function getTerrainBonusForClass(terrainId, classId) {
    const terrain = TERRAIN_CLASS_ADAPTATION[terrainId];
    if (!terrain) return { defBonus: 0, avoidBonus: 0, moveCost: 1 };
    const classBonus = terrain[classId];
    if (!classBonus) return { defBonus: 0, avoidBonus: 0, moveCost: 1 };
    return { ...classBonus };
  }

  function getEffectiveMoveCost(terrain, unitClassId) {
    if (!unitClassId) return terrain.moveCost;
    const bonus = getTerrainBonusForClass(terrain.id, unitClassId);
    return bonus.moveCost;
  }

  function getEffectiveDefBonus(terrain, unitClassId, isMagic) {
    if (isMagic) return 0;
    if (!unitClassId) return terrain.defBonus;
    const bonus = getTerrainBonusForClass(terrain.id, unitClassId);
    return bonus.defBonus;
  }

  function getEffectiveAvoidBonus(terrain, unitClassId) {
    if (!unitClassId) return terrain.avoidBonus;
    const bonus = getTerrainBonusForClass(terrain.id, unitClassId);
    return bonus.avoidBonus;
  }

  const DIRECTIONS = [
    { x: 0, y: -1 },
    { x: 1, y: 0 },
    { x: 0, y: 1 },
    { x: -1, y: 0 }
  ];

  function createCoord(x, y) {
    return { x: Math.floor(x), y: Math.floor(y) };
  }

  function coordEquals(a, b) {
    return a.x === b.x && a.y === b.y;
  }

  function coordKey(coord) {
    return `${coord.x},${coord.y}`;
  }

  function manhattanDistance(a, b) {
    return Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
  }

  function chebyshevDistance(a, b) {
    return Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
  }

  function createGrid(width, height, defaultTerrainId) {
    const terrainId = defaultTerrainId || 'plain';
    const tiles = [];
    for (let y = 0; y < height; y++) {
      const row = [];
      for (let x = 0; x < width; x++) {
        row.push({
          x: x,
          y: y,
          terrain: TERRAIN[terrainId.toUpperCase()] || TERRAIN.PLAIN
        });
      }
      tiles.push(row);
    }
    return {
      width: width,
      height: height,
      tiles: tiles
    };
  }

  function getTile(grid, x, y) {
    if (x < 0 || x >= grid.width || y < 0 || y >= grid.height) {
      return null;
    }
    return grid.tiles[y][x];
  }

  function setTerrain(grid, x, y, terrainId) {
    const tile = getTile(grid, x, y);
    if (!tile) return false;
    const terrain = TERRAIN[terrainId.toUpperCase()];
    if (!terrain) return false;
    tile.terrain = terrain;
    return true;
  }

  function isInBounds(grid, x, y) {
    return x >= 0 && x < grid.width && y >= 0 && y < grid.height;
  }

  function getNeighbors(grid, x, y) {
    const neighbors = [];
    for (let i = 0; i < DIRECTIONS.length; i++) {
      const nx = x + DIRECTIONS[i].x;
      const ny = y + DIRECTIONS[i].y;
      const tile = getTile(grid, nx, ny);
      if (tile) {
        neighbors.push(tile);
      }
    }
    return neighbors;
  }

  function getMovableRange(grid, startX, startY, movePoints, units, unitClassId) {
    const visited = new Map();
    const queue = [{ x: startX, y: startY, cost: 0 }];
    visited.set(coordKey({ x: startX, y: startY }), 0);
    const unitPositions = new Set();
    if (units) {
      for (const unit of units) {
        if (unit.x !== startX || unit.y !== startY) {
          unitPositions.add(coordKey(unit));
        }
      }
    }

    while (queue.length > 0) {
      queue.sort((a, b) => a.cost - b.cost);
      const current = queue.shift();
      const currentKey = coordKey(current);

      if (current.cost > visited.get(currentKey)) continue;

      const neighbors = getNeighbors(grid, current.x, current.y);
      for (const neighbor of neighbors) {
        const nKey = coordKey(neighbor);
        const moveCost = getEffectiveMoveCost(neighbor.terrain, unitClassId);
        const newCost = current.cost + moveCost;

        if (newCost > movePoints) continue;
        if (unitPositions.has(nKey)) continue;

        if (!visited.has(nKey) || newCost < visited.get(nKey)) {
          visited.set(nKey, newCost);
          queue.push({ x: neighbor.x, y: neighbor.y, cost: newCost });
        }
      }
    }

    const result = [];
    for (const [key, cost] of visited.entries()) {
      const [x, y] = key.split(',').map(Number);
      result.push({ x, y, cost });
    }
    return result;
  }

  function findPath(grid, startX, startY, endX, endY, movePoints, units, unitClassId) {
    const movable = getMovableRange(grid, startX, startY, movePoints, units, unitClassId);
    const endKey = coordKey({ x: endX, y: endY });
    const movableMap = new Map();
    for (const tile of movable) {
      movableMap.set(coordKey(tile), tile.cost);
    }

    if (!movableMap.has(endKey)) {
      return null;
    }

    const cameFrom = new Map();
    const costSoFar = new Map();
    const startKey = coordKey({ x: startX, y: startY });
    costSoFar.set(startKey, 0);

    const openSet = [{ x: startX, y: startY, priority: 0 }];

    while (openSet.length > 0) {
      openSet.sort((a, b) => a.priority - b.priority);
      const current = openSet.shift();
      const currentKey = coordKey(current);

      if (current.x === endX && current.y === endY) {
        const path = [];
        let curKey = endKey;
        while (curKey !== startKey) {
          const [cx, cy] = curKey.split(',').map(Number);
          path.unshift({ x: cx, y: cy });
          curKey = cameFrom.get(curKey);
        }
        path.unshift({ x: startX, y: startY });
        return {
          path: path,
          totalCost: movableMap.get(endKey)
        };
      }

      const neighbors = getNeighbors(grid, current.x, current.y);
      for (const neighbor of neighbors) {
        const nKey = coordKey(neighbor);
        if (!movableMap.has(nKey)) continue;

        const newCost = costSoFar.get(currentKey) + getEffectiveMoveCost(neighbor.terrain, unitClassId);
        if (!costSoFar.has(nKey) || newCost < costSoFar.get(nKey)) {
          costSoFar.set(nKey, newCost);
          const priority = newCost + manhattanDistance(neighbor, { x: endX, y: endY });
          openSet.push({ x: neighbor.x, y: neighbor.y, priority: priority });
          cameFrom.set(nKey, currentKey);
        }
      }
    }

    return null;
  }

  function getAttackRange(grid, x, y, minRange, maxRange) {
    const tiles = [];
    for (let dy = -maxRange; dy <= maxRange; dy++) {
      for (let dx = -maxRange; dx <= maxRange; dx++) {
        const dist = Math.abs(dx) + Math.abs(dy);
        if (dist < minRange || dist > maxRange) continue;
        const nx = x + dx;
        const ny = y + dy;
        if (!isInBounds(grid, nx, ny)) continue;
        tiles.push({ x: nx, y: ny, distance: dist });
      }
    }
    return tiles;
  }

  return {
    TERRAIN,
    TERRAIN_CLASS_ADAPTATION,
    DIRECTIONS,
    createCoord,
    coordEquals,
    coordKey,
    manhattanDistance,
    chebyshevDistance,
    createGrid,
    getTile,
    setTerrain,
    isInBounds,
    getNeighbors,
    getTerrainBonusForClass,
    getEffectiveMoveCost,
    getEffectiveDefBonus,
    getEffectiveAvoidBonus,
    getMovableRange,
    findPath,
    getAttackRange
  };
}));
