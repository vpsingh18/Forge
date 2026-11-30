// Lightweight pure-JS QR Code SVG generator (Version 2, 25x25, Error Correction Level L, Byte Mode)
// Encodes up to 32 bytes (plenty for member IDs like "member-1") and is scannable by jsqr.

const GF_EXP = new Uint8Array(512)
const GF_LOG = new Uint8Array(256)
{
    let x = 1
    for (let i = 0; i < 255; i++) {
        GF_EXP[i] = x
        GF_LOG[x] = i
        x <<= 1
        if (x & 0x100) x ^= 0x11d
    }
    for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255]
}

function gfMul(a, b) {
    if (a === 0 || b === 0) return 0
    return GF_EXP[GF_LOG[a] + GF_LOG[b]]
}

function rsGeneratorPoly(degree) {
    let poly = [1]
    for (let i = 0; i < degree; i++) {
        const next = new Array(poly.length + 1).fill(0)
        for (let j = 0; j < poly.length; j++) {
            next[j] ^= poly[j]
            next[j + 1] ^= gfMul(poly[j], GF_EXP[i])
        }
        poly = next
    }
    return poly
}

function rsEncode(data, ecCount) {
    const gen = rsGeneratorPoly(ecCount)
    const res = new Uint8Array(data.length + ecCount)
    res.set(data)
    for (let i = 0; i < data.length; i++) {
        const coef = res[i]
        if (coef !== 0) {
            for (let j = 0; j < gen.length; j++) {
                res[i + j] ^= gfMul(gen[j], coef)
            }
        }
    }
    return res.slice(data.length)
}

function encodeQR(text) {
    const bytes = new TextEncoder().encode(text.slice(0, 32))
    // Version 2-L: 34 data codewords, 10 EC codewords
    const bits = []
    const pushBits = (val, len) => {
        for (let i = len - 1; i >= 0; i--) bits.push((val >> i) & 1)
    }
    pushBits(0b0100, 4) // Byte mode
    pushBits(bytes.length, 8)
    for (const b of bytes) pushBits(b, 8)
    pushBits(0, Math.min(4, 34 * 8 - bits.length))
    while (bits.length % 8 !== 0) bits.push(0)
    const padBytes = [0xec, 0x11]
    let padIdx = 0
    while (bits.length < 34 * 8) {
        pushBits(padBytes[padIdx % 2], 8)
        padIdx++
    }

    const data = new Uint8Array(34)
    for (let i = 0; i < 34; i++) {
        let byte = 0
        for (let b = 0; b < 8; b++) byte = (byte << 1) | bits[i * 8 + b]
        data[i] = byte
    }
    const ec = rsEncode(data, 10)
    const full = new Uint8Array(44)
    full.set(data)
    full.set(ec, 34)

    const size = 25
    const grid = Array.from({ length: size }, () => new Array(size).fill(null))
    const reserved = Array.from({ length: size }, () => new Array(size).fill(false))

    const setMod = (r, c, val, isRes = true) => {
        if (r >= 0 && r < size && c >= 0 && c < size) {
            grid[r][c] = val ? 1 : 0
            if (isRes) reserved[r][c] = true
        }
    }

    const placeFinder = (r0, c0) => {
        for (let r = -1; r <= 7; r++) {
            for (let c = -1; c <= 7; c++) {
                const inOuter = r >= 0 && r <= 6 && c >= 0 && c <= 6
                const isBorder = r === 0 || r === 6 || c === 0 || c === 6
                const isCenter = r >= 2 && r <= 4 && c >= 2 && c <= 4
                setMod(r0 + r, c0 + c, inOuter && (isBorder || isCenter))
            }
        }
    }
    placeFinder(0, 0)
    placeFinder(0, size - 7)
    placeFinder(size - 7, 0)

    // Alignment pattern at (18, 18) for Version 2
    for (let r = -2; r <= 2; r++) {
        for (let c = -2; c <= 2; c++) {
            const on = Math.abs(r) === 2 || Math.abs(c) === 2 || (r === 0 && c === 0)
            setMod(18 + r, 18 + c, on)
        }
    }

    // Timing patterns
    for (let i = 8; i < size - 8; i++) {
        setMod(6, i, i % 2 === 0)
        setMod(i, 6, i % 2 === 0)
    }

    // Dark module & reserve format info
    setMod(size - 8, 8, 1)
    for (let i = 0; i < 9; i++) {
        if (i !== 6) {
            reserved[8][i] = true
            reserved[i][8] = true
        }
    }
    for (let i = size - 8; i < size; i++) {
        reserved[8][i] = true
        reserved[i][8] = true
    }

    // Place data bits (zigzag)
    const allBits = []
    for (const b of full) {
        for (let i = 7; i >= 0; i--) allBits.push((b >> i) & 1)
    }
    let bitIdx = 0
    let dir = -1
    for (let col = size - 1; col > 0; col -= 2) {
        if (col === 6) col--
        for (let row = dir === -1 ? size - 1 : 0; dir === -1 ? row >= 0 : row < size; row += dir) {
            for (let dc = 0; dc < 2; dc++) {
                const c = col - dc
                if (!reserved[row][c]) {
                    const bit = bitIdx < allBits.length ? allBits[bitIdx++] : 0
                    // Mask 0: (row + col) % 2 === 0
                    const masked = (row + c) % 2 === 0 ? bit ^ 1 : bit
                    grid[row][c] = masked
                }
            }
        }
        dir *= -1
    }

    // Format info for EC Level L (01) + Mask 0 (000) -> 0b111011111000100
    const fmt = 0b111011111000100
    for (let i = 0; i < 15; i++) {
        const bit = (fmt >> (14 - i)) & 1
        // Horizontal
        if (i < 6) grid[8][i] = bit
        else if (i < 8) grid[8][i + 1] = bit
        else grid[8][size - 15 + i] = bit
        // Vertical
        if (i < 7) grid[size - 1 - i][8] = bit
        else if (i < 9) grid[15 - i][8] = bit
        else grid[14 - i][8] = bit
    }

    return grid
}

export default function QRCode({ value = 'member-1', size = 176 }) {
    const grid = encodeQR(String(value))
    const modules = grid.length
    const quiet = 2
    const total = modules + quiet * 2

    return (
        <svg
            width={size}
            height={size}
            viewBox={`0 0 ${total} ${total}`}
            shapeRendering="crispEdges"
            style={{ background: '#FFFFFF', borderRadius: 12, display: 'block', margin: '0 auto' }}
            aria-label={`QR Code for ${value}`}
        >
            <rect width={total} height={total} fill="#FFFFFF" />
            {grid.map((row, r) =>
                row.map((cell, c) =>
                    cell === 1 ? (
                        <rect
                            key={`${r}-${c}`}
                            x={c + quiet}
                            y={r + quiet}
                            width={1}
                            height={1}
                            fill="#111111"
                        />
                    ) : null
                )
            )}
        </svg>
    )
}
