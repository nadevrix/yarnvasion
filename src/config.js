// Tuning, biomes and looks. Everything a designer would want to touch lives here.
export const ROUND = 10          // seconds. The whole game turns on this number.
export const FLUID_Y = -3
export const HALF = { x: 4, z: 5 }
export const TOY = { r: 0.36, speed: 4.7, accel: 44, air: 0.42, jump: 8.5, gravity: 25, stun: 0.65 }

// liquid / floor / rock: photos from materials.json. a, b: the two floor colours.
// tone: how the film is developed there, a colour and how much the picture leans to it. sun: the colour of the light.
export const ROOM_TONE = [0.92, 1.08, 0.90, 0.30]
export const BIOMES = {
  forge:  { tone: [1.22, 0.92, 0.70, 0.30], sun: '#ffd9a8', sky: ['#3a1713', '#d9653a'], fluid: ['#e8481c', '#ff8a1e', '#ffc83a'], liquid: 'lava', floor: 'rock', rock: 'rock', a: '#8d8288', b: '#6f666d', accent: '#ffe14d', drop: '#ff9a1f' },
  lab:    { tone: [0.94, 1.12, 0.74, 0.34], sun: '#f2ffd2', sky: ['#1f4a45', '#a9cf6a'], fluid: ['#4f9e1c', '#86c926', '#2f7d2c'], liquid: 'water', floor: 'steel', rock: 'sheet', a: '#b9c2c4', b: '#8f9a9e', accent: '#ff2742', drop: '#b6f22a' },
  polar:  { tone: [0.80, 1.00, 1.24, 0.38], sun: '#dcecff', sky: ['#4f86c4', '#dcebf5'], fluid: ['#1f5c96', '#3f86bd', '#6fb0d8'], liquid: 'water', floor: 'ice', rock: 'snow', a: '#d9eef7', b: '#b4d8ea', accent: '#f0604a', drop: '#cfeaf7' },
  sweets: { tone: [1.18, 0.96, 0.74, 0.28], sun: '#ffe2bc', sky: ['#8fb7dd', '#f7ddc4'], fluid: ['#d9402a', '#e8583a', '#b82d1f'], liquid: 'water', floor: 'pizza', rock: 'candy', a: '#b9b2aa', b: '#b9b2aa', accent: '#3fae6a', drop: '#ff7a5c' },
  canyon: { tone: [1.24, 0.97, 0.62, 0.48], sun: '#ffdf9e', sky: ['#3f8fc0', '#f0d3a0'], fluid: ['#c98f4a', '#dba862', '#b0763a'], liquid: 'mud', floor: 'cliff', rock: 'cliff', a: '#d98a5a', b: '#c27248', accent: '#2f9c8c', drop: '#e8bd7c' },
  sea:    { tone: [0.78, 1.04, 1.06, 0.36], sun: '#f2f0d2', sky: ['#2f8fd0', '#d3edf5'], fluid: ['#0f7fa8', '#2aa5b8', '#0a5f8c'], liquid: 'water', floor: 'wood', rock: 'wood', a: '#c48f5e', b: '#a87446', accent: '#e8503a', drop: '#bdeef0' },
}

export const COLORS = ['#d8323a', '#ee7a26', '#f2bd2c', '#6fae35', '#1f8f74', '#2f9fd6', '#2f55b8', '#7a45b8', '#e0689c', '#2b2b33', '#f3eee2']
export const SKINS = ['#f3c8a4', '#e0a67c', '#c08558', '#8f5a3a', '#5f3a27', '#f2d06a', '#e58a9a', '#8fbfe0']
export const HAIRS = ['quiff', 'flat', 'bob', 'spikes', 'tail', 'long', 'afro', 'pigtails', 'buns', 'mohawk', 'bowl', 'ringlets', 'none']
// Shoes are dealt, one colour each, so two people dressed the same can still be told apart. Whoever picks a colour in the menu keeps it.
export const SHOES = [...COLORS, '#8a5a34']
export const HAIR_COLORS = ['#5a3420', '#1f1a1a', '#c98f3f', '#b5482a', '#9a9a9a', '#d85a94', '#3f7fc4']
export const HATS = ['none', 'cap', 'beanie', 'cone', 'crown', 'spinner', 'bucket', 'box', 'bow']
export const WEARS = ['none', 'pack', 'scarf', 'cape', 'float', 'skirt']
// The three scientists behind the glass.
export const ALIENS = [{ alien: true, own: 'tape', skin: '#6fb53a', suit: '#4a3570' }, { alien: true, own: 'tufts', skin: '#4f9e46', suit: '#8f2f33' }, { alien: true, own: 'thimble', skin: '#93bf45', suit: '#22606a' }]

// Rivals go from hopeless to nearly perfect. The last one almost never slips.
export const RIVALS = [
  ['Loose Thread', 0.46], ['Hand Wash Only', 0.52], ['Left Sock', 0.58], ['Itchy Sweater', 0.63], ['Dropped Stitch', 0.68], ['Pom Pom', 0.73],
  ['Tangled Ted', 0.78], ['Moth Bait', 0.83], ['Grandma’s Gift', 0.88], ['100% Merino', 0.94], ['Steel Needle', 0.99],
]
