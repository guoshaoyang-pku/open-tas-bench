// Auto-generated verbatim from Gryczka/cloudflare-multiplayer-2d-golf-demo
// Commit: 073ebcb314f0bd758b4557ebc11802a96f5d6b76 (MIT License)

// --- src/game/courses.ts ---
                                                 

export const DEFAULT_COURSE_ID = 'edge-links'

/** Demo course used by every room in this reference app. */
export const EDGE_LINKS         = {
  id: DEFAULT_COURSE_ID,
  name: 'Durable Links',
  holes: [
    {
      id: 'edge-links-1',
      name: 'Straight Through Cache',
      par: 2,
      width: 1000,
      height: 600,
      tee: { x: 130, y: 300 },
      cup: { x: 850, y: 300, radius: 18 },
      walls: [
        { x: 300, y: 130, width: 28, height: 140 },
        { x: 300, y: 330, width: 28, height: 140 },
      ],
      terrain: [
        {
          id: 'h1-sand-left',
          label: 'bunker',
          kind: 'sand',
          rect: { x: 515, y: 230, width: 115, height: 140 },
        },
        {
          id: 'h1-rough-top',
          label: 'rough',
          kind: 'rough',
          rect: { x: 680, y: 90, width: 160, height: 80 },
        },
      ],
      note: 'A warm-up hole with a split gateway and one bunker in the preferred line.',
    },
    {
      id: 'edge-links-2',
      name: 'Dogleg Durable',
      par: 3,
      width: 1000,
      height: 600,
      tee: { x: 145, y: 470 },
      cup: { x: 830, y: 145, radius: 18 },
      walls: [
        { x: 365, y: 80, width: 34, height: 360 },
        { x: 575, y: 230, width: 34, height: 300 },
      ],
      terrain: [
        {
          id: 'h2-sand-corner',
          label: 'corner bunker',
          kind: 'sand',
          rect: { x: 420, y: 395, width: 120, height: 95 },
        },
        {
          id: 'h2-water-top',
          label: 'water',
          kind: 'water',
          rect: { x: 625, y: 70, width: 130, height: 110 },
        },
      ],
      note: 'Bank around the first wall, then thread the second channel toward the cup.',
    },
    {
      id: 'edge-links-3',
      name: 'Workers Bunker Run',
      par: 4,
      width: 1000,
      height: 600,
      tee: { x: 135, y: 300 },
      cup: { x: 865, y: 300, radius: 18 },
      walls: [
        { x: 250, y: 110, width: 38, height: 155 },
        { x: 250, y: 335, width: 38, height: 155 },
        { x: 725, y: 115, width: 38, height: 150 },
        { x: 725, y: 335, width: 38, height: 150 },
      ],
      terrain: [
        {
          id: 'h3-sand-mid',
          label: 'wide bunker',
          kind: 'sand',
          rect: { x: 410, y: 220, width: 160, height: 160 },
        },
        {
          id: 'h3-water-right',
          label: 'water',
          kind: 'water',
          rect: { x: 610, y: 205, width: 105, height: 190 },
        },
        {
          id: 'h3-rough-bottom',
          label: 'rough',
          kind: 'rough',
          rect: { x: 360, y: 465, width: 250, height: 65 },
        },
      ],
      note: 'A final hole where a straight shot dies in sand or splashes in water.',
    },
  ],
}

export const COURSES                         = {
  [EDGE_LINKS.id]: EDGE_LINKS,
}

export function getCourse(courseId        )         {
  return COURSES[courseId] ?? EDGE_LINKS
}

export function getHole(courseId        , holeIndex        )             {
  const course = getCourse(courseId)
  return course.holes[Math.min(Math.max(holeIndex, 0), course.holes.length - 1)]
}


// --- src/game/hazards.ts ---
                                                                  

                                   
                  
               
               
                
 

export const HAZARDS                                       = {
  fairway: {
    kind: 'fairway',
    label: 'Fairway',
    color: '#4ade80',
    effect: 'Standard roll and friction.',
  },
  rough: {
    kind: 'rough',
    label: 'Rough',
    color: '#2f6b3d',
    effect: 'Slows the ball.',
  },
  sand: {
    kind: 'sand',
    label: 'Sand / bunker',
    color: '#e9c46a',
    effect: 'Heavy drag; shots die quickly.',
  },
  water: {
    kind: 'water',
    label: 'Water',
    color: '#38bdf8',
    effect: 'Adds one penalty stroke and resets to your shot start.',
  },
  wall: {
    kind: 'wall',
    label: 'Wall',
    color: '#123524',
    effect: 'Bounces the ball.',
  },
}

export function terrainColor(kind             )         {
  return HAZARDS[kind].color
}

export function hazardsForHole(hole            )                     {
  const kinds = new Set            ()
  for (const terrain of hole.terrain) {
    kinds.add(terrain.kind)
  }
  if (hole.walls.length > 0) {
    kinds.add('wall')
  }

  return Array.from(kinds).map((kind) => HAZARDS[kind])
}


// --- src/game/physics.ts ---
                                                                                           

// Tuned for an arcade feel rather than real-world units. The Durable Object uses
// this deterministic simulator as the source of truth, then broadcasts keyframes
// so every client animates the same shot.
const BALL_RADIUS = 11
const BOUNCE = 0.72
const DT = 1 / 60
const MAX_STEPS = 60 * 8
const STOP_SPEED = 10
const CUP_CAPTURE_SPEED = 260
const MIN_SHOT_SPEED = 130
const MAX_SHOT_SPEED = 970

const FRICTION_BY_TERRAIN                              = {
  fairway: 230,
  rough: 370,
  sand: 680,
  water: 0,
}

function clamp(value        , min        , max        )         {
  return Math.min(Math.max(value, min), max)
}

function distance(a       , b       )         {
  return Math.hypot(a.x - b.x, a.y - b.y)
}

function pointInRect(point       , rect      )          {
  return (
    point.x >= rect.x &&
    point.x <= rect.x + rect.width &&
    point.y >= rect.y &&
    point.y <= rect.y + rect.height
  )
}

function terrainAt(hole            , point       )              {
  const zone = hole.terrain.find((terrain) => pointInRect(point, terrain.rect))
  return zone?.kind ?? 'fairway'
}

export function simulateShot(
  hole            ,
  start       ,
  intent            ,
)             {
  const power = clamp(intent.power, 0, 1)
  const position = { x: start.x, y: start.y }
  const previous = { x: start.x, y: start.y }
  const velocity = {
    x: Math.cos(intent.angle) * (MIN_SHOT_SPEED + power * MAX_SHOT_SPEED),
    y: Math.sin(intent.angle) * (MIN_SHOT_SPEED + power * MAX_SHOT_SPEED),
  }
  const keyframes = [{ t: 0, x: position.x, y: position.y }]
  let penaltyStrokes = 0
  let sunk = false

  for (let step = 1; step <= MAX_STEPS; step += 1) {
    previous.x = position.x
    previous.y = position.y
    position.x += velocity.x * DT
    position.y += velocity.y * DT

    bounceOffBounds(position, velocity, hole.width, hole.height)
    for (const wall of hole.walls) {
      resolveWallCollision(position, previous, velocity, wall)
    }

    if (terrainAt(hole, position) === 'water') {
      // Water costs one penalty stroke and returns the ball to its starting lie.
      // The extra return keyframe gives clients time to render the splash.
      penaltyStrokes = 1
      keyframes.push({
        t: Math.round(step * DT * 1000),
        x: position.x,
        y: position.y,
      })
      keyframes.push({
        t: Math.round(step * DT * 1000 + 350),
        x: start.x,
        y: start.y,
      })
      return {
        final: { x: start.x, y: start.y },
        keyframes,
        penaltyStrokes,
        sunk: false,
      }
    }

    const speed = Math.hypot(velocity.x, velocity.y)
    if (distance(position, hole.cup) <= hole.cup.radius && speed <= CUP_CAPTURE_SPEED) {
      sunk = true
      position.x = hole.cup.x
      position.y = hole.cup.y
      velocity.x = 0
      velocity.y = 0
    } else if (speed > 0) {
      const friction = FRICTION_BY_TERRAIN[terrainAt(hole, position)]
      const nextSpeed = Math.max(0, speed - friction * DT)
      const scale = nextSpeed / speed
      velocity.x *= scale
      velocity.y *= scale
    }

    if (step % 2 === 0 || sunk) {
      keyframes.push({
        t: Math.round(step * DT * 1000),
        x: position.x,
        y: position.y,
      })
    }

    if (sunk || Math.hypot(velocity.x, velocity.y) <= STOP_SPEED) {
      break
    }
  }

  const last = keyframes[keyframes.length - 1]
  if (!last || last.x !== position.x || last.y !== position.y) {
    keyframes.push({
      t: Math.round((keyframes.length + 1) * 33),
      x: position.x,
      y: position.y,
    })
  }

  return {
    final: { x: position.x, y: position.y },
    keyframes,
    penaltyStrokes,
    sunk,
  }
}

function bounceOffBounds(
  position       ,
  velocity       ,
  width        ,
  height        ,
)       {
  if (position.x < BALL_RADIUS) {
    position.x = BALL_RADIUS
    velocity.x = Math.abs(velocity.x) * BOUNCE
  } else if (position.x > width - BALL_RADIUS) {
    position.x = width - BALL_RADIUS
    velocity.x = -Math.abs(velocity.x) * BOUNCE
  }

  if (position.y < BALL_RADIUS) {
    position.y = BALL_RADIUS
    velocity.y = Math.abs(velocity.y) * BOUNCE
  } else if (position.y > height - BALL_RADIUS) {
    position.y = height - BALL_RADIUS
    velocity.y = -Math.abs(velocity.y) * BOUNCE
  }
}

function resolveWallCollision(
  position       ,
  previous       ,
  velocity       ,
  wall      ,
)       {
  if (!circleIntersectsRect(position, BALL_RADIUS, wall)) {
    return
  }

  const left = wall.x - BALL_RADIUS
  const right = wall.x + wall.width + BALL_RADIUS
  const top = wall.y - BALL_RADIUS
  const bottom = wall.y + wall.height + BALL_RADIUS

  if (previous.x <= left) {
    position.x = left
    velocity.x = -Math.abs(velocity.x) * BOUNCE
    return
  }

  if (previous.x >= right) {
    position.x = right
    velocity.x = Math.abs(velocity.x) * BOUNCE
    return
  }

  if (previous.y <= top) {
    position.y = top
    velocity.y = -Math.abs(velocity.y) * BOUNCE
    return
  }

  if (previous.y >= bottom) {
    position.y = bottom
    velocity.y = Math.abs(velocity.y) * BOUNCE
    return
  }

  const overlaps = [
    { axis: 'x'         , amount: Math.abs(position.x - left), sign: -1 },
    { axis: 'x'         , amount: Math.abs(position.x - right), sign: 1 },
    { axis: 'y'         , amount: Math.abs(position.y - top), sign: -1 },
    { axis: 'y'         , amount: Math.abs(position.y - bottom), sign: 1 },
  ].sort((a, b) => a.amount - b.amount)

  // If the previous position is ambiguous, resolve along the shallowest overlap
  // so a fast ball does not get trapped inside a wall rectangle.
  const side = overlaps[0]
  if (side.axis === 'x') {
    position.x = side.sign < 0 ? left : right
    velocity.x = Math.abs(velocity.x) * side.sign * BOUNCE
  } else {
    position.y = side.sign < 0 ? top : bottom
    velocity.y = Math.abs(velocity.y) * side.sign * BOUNCE
  }
}

function circleIntersectsRect(point       , radius        , rect      )          {
  const closestX = clamp(point.x, rect.x, rect.x + rect.width)
  const closestY = clamp(point.y, rect.y, rect.y + rect.height)
  const dx = point.x - closestX
  const dy = point.y - closestY
  return dx * dx + dy * dy <= radius * radius
}


// --- src/game/scoring.ts ---
                                                      

const MAX_STROKES_OVER_PAR = 5

/** Maximum strokes allowed on a hole before a player is picked up. */
export function pickupLimit(par        )         {
  return par + MAX_STROKES_OVER_PAR
}

export function scoreToPar(strokes        , par        )         {
  return strokes - par
}

export function totalScoreToPar(strokes          , pars          )         {
  return strokes.reduce((total, value, index) => {
    if (value <= 0) {
      return total
    }
    return total + scoreToPar(value, pars[index] ?? 0)
  }, 0)
}

export function formatScoreToPar(value        )         {
  if (value === 0) {
    return 'E'
  }
  return value > 0 ? `+${value}` : `${value}`
}

export function holeScoreLabel(strokes        , par        , pickedUp         )         {
  if (strokes <= 0) {
    return '-'
  }
  if (pickedUp) {
    return `${strokes} (${formatScoreToPar(scoreToPar(strokes, par))} pickup)`
  }

  const relative = scoreToPar(strokes, par)
  if (strokes === 1) {
    return 'Ace'
  }
  if (relative <= -2) {
    return 'Eagle'
  }
  if (relative === -1) {
    return 'Birdie'
  }
  if (relative === 0) {
    return 'Par'
  }
  if (relative === 1) {
    return 'Bogey'
  }
  if (relative === 2) {
    return 'Double bogey'
  }
  return `${formatScoreToPar(relative)} over`
}

export function currentHoleStrokes(player                    , holeIndex        )         {
  return player?.strokes[holeIndex] ?? 0
}

export function currentStrokeCopy(
  player                    ,
  hole            ,
  holeIndex        ,
)         {
  if (!player || player.role !== 'golfer') {
    return 'Spectating'
  }

  const strokes = currentHoleStrokes(player, holeIndex)
  const limit = pickupLimit(hole.par)
  const nextStroke = Math.min(strokes + 1, limit)
  const relative = formatScoreToPar(scoreToPar(strokes, hole.par))

  if (player.inHole) {
    return `In the cup · ${holeScoreLabel(strokes, hole.par, player.pickedUp)}`
  }
  if (player.pickedUp) {
    return `Picked up · ${formatScoreToPar(scoreToPar(strokes, hole.par))}`
  }
  if (strokes === 0) {
    return `Stroke 1 · par ${hole.par} · pickup at ${limit}`
  }
  return `Stroke ${nextStroke} · ${relative} · pickup at ${limit}`
}


