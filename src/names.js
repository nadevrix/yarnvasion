// Nicknames for playing online. They come from these two lists, never from a keyboard, so nobody can write anything nasty.
export const FIRST = ['Fuzzy', 'Itchy', 'Wobbly', 'Woolly', 'Sleepy', 'Grumpy', 'Lucky', 'Dizzy', 'Cosmic', 'Turbo', 'Tiny', 'Mighty', 'Sneaky', 'Salty', 'Spicy', 'Silly', 'Brave', 'Clumsy', 'Fluffy', 'Frozen', 'Golden', 'Jolly', 'Wild', 'Zippy']
export const LAST = ['Button', 'Mitten', 'Beanie', 'Bobbin', 'Pompom', 'Sock', 'Noodle', 'Needle', 'Thimble', 'Zipper', 'Scarf', 'Patch', 'Tassel', 'Poncho', 'Slipper', 'Sweater', 'Quilt', 'Ribbon', 'Stitch', 'Bunny', 'Llama', 'Sheep', 'Moth', 'Comet']
export const nickname = ([a, b]) => `${FIRST[a]} ${LAST[b]}`
export const anyName = () => [Math.floor(Math.random() * FIRST.length), Math.floor(Math.random() * LAST.length)]
export const isName = (v) => Array.isArray(v) && v.length === 2 && Number.isInteger(v[0]) && Number.isInteger(v[1]) && v[0] >= 0 && v[1] >= 0 && v[0] < FIRST.length && v[1] < LAST.length
