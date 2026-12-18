import { deflateSync, crc32 } from "node:zlib";
import { writeFileSync } from "node:fs";
function int(n) {
  const b = Buffer.alloc(4);
  b.writeUInt32BE(n);
  return b;
}
function chunk(k, v) {
  const body = Buffer.concat([Buffer.from(k), v]);
  return Buffer.concat([int(v.length), body, int(crc32(body))]);
}
for (const size of [192, 512]) {
  const pixels = Buffer.alloc((size * 3 + 1) * size);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const color = [0, 0, 0];
      for (let i = 0; i < 4; i++)
        for (let j = 0; j < 4; j++) {
          const a = (x + i / 4) / size - 0.5,
            b = (y + j / 4) / size,
            u = Math.abs(a);
          let c = [20, 99, 78];
          if (
            u < 0.314 &&
            u > 0.016 &&
            b > 0.32 + 1.05 * (u - 0.24) ** 2 &&
            b < 0.69 + 1.05 * (u - 0.24) ** 2
          )
            c = a < 0 ? [249, 252, 233] : [176, 226, 199];
          if (
            u < 0.236 &&
            u > 0.08 &&
            [0.44, 0.5, 0.56].some(
              (t) => Math.abs(b - t - 1.05 * (u - 0.24) ** 2) < 0.009,
            )
          )
            c = [20, 99, 78];
          if (Math.hypot(a, b - 0.219) < 0.067) c = [255, 217, 134];
          c.forEach((v, k) => (color[k] += v / 16));
        }
      pixels.set(color, (1 + size * 3) * y + 1 + 3 * x);
    }
  writeFileSync(
    "public/icon-" + size + ".png",
    Buffer.concat([
      Buffer.from("89504e470d0a1a0a", "hex"),
      chunk(
        "IHDR",
        Buffer.concat([int(size), int(size), Buffer.from([8, 2, 0, 0, 0])]),
      ),
      chunk("IDAT", deflateSync(pixels)),
      chunk("IEND", Buffer.alloc(0)),
    ]),
  );
}
