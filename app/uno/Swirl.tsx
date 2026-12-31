"use client";

import { useEffect, useRef } from "react";
import type { Color } from "@/lib/uno/engine";
import styles from "./uno.module.css";

const PIXEL = 5;
const FRAME_MS = 1000 / 24;

type Rgb = [number, number, number];

/** Dark and bright paint for each current color. The menu uses its own mix. */
const PAINT: Record<Color | "menu", [Rgb, Rgb]> = {
  menu: [[0.13, 0.2, 0.32], [0.62, 0.17, 0.27]],
  red: [[0.24, 0.07, 0.11], [0.66, 0.17, 0.2]],
  yellow: [[0.28, 0.17, 0.05], [0.7, 0.46, 0.09]],
  green: [[0.05, 0.2, 0.17], [0.12, 0.46, 0.3]],
  blue: [[0.06, 0.13, 0.29], [0.13, 0.37, 0.68]],
};

const VERTEX = "attribute vec2 p; void main() { gl_Position = vec4(p, 0.0, 1.0); }";

const FRAGMENT = `
precision highp float;
uniform vec2 size;
uniform float time;
uniform vec3 dark;
uniform vec3 bright;
void main() {
  vec2 p = (gl_FragCoord.xy - 0.5 * size) / length(size);
  float r = length(p);
  float turn = 5.0 * exp(-2.5 * r) + time * 0.05;
  p = mat2(cos(turn), -sin(turn), sin(turn), cos(turn)) * p * 9.0;
  for (int i = 0; i < 4; i++) {
    float n = float(i);
    p += 0.75 * vec2(sin(p.y * 1.4 + time * 0.23 + n), cos(p.x * 1.2 - time * 0.19 + n * 1.7));
  }
  float v = 0.5 + 0.5 * sin(p.x + 0.8 * p.y);
  v = floor(v * 6.0) / 5.0;
  vec3 paint = mix(dark, bright, smoothstep(0.25, 0.85, v));
  paint = mix(paint, vec3(0.05, 0.07, 0.1), 0.55 * step(v, 0.1));
  gl_FragColor = vec4(paint * (1.0 - 0.75 * r), 1.0);
}`;

/** A slow pixelated paint swirl behind the table, in the current color. */
export function Swirl({ tint }: { tint: Color | null }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const target = useRef(PAINT.menu);

  useEffect(() => {
    target.current = PAINT[tint ?? "menu"];
  }, [tint]);

  useEffect(() => {
    const element = canvas.current;
    const gl = element?.getContext("webgl");
    // Without WebGL the plain CSS gradient behind the canvas shows instead.
    if (!element || !gl) return;

    const program = gl.createProgram();
    for (const [type, source] of [
      [gl.VERTEX_SHADER, VERTEX],
      [gl.FRAGMENT_SHADER, FRAGMENT],
    ] as const) {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return;
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const corner = gl.getAttribLocation(program, "p");
    gl.enableVertexAttribArray(corner);
    gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0);
    const at = (name: string) => gl.getUniformLocation(program, name);
    const uniforms = { size: at("size"), time: at("time"), dark: at("dark"), bright: at("bright") };

    const still = window.matchMedia("(prefers-reduced-motion: reduce)");
    const paint = structuredClone(target.current);
    let last = 0;
    let frame = 0;

    const draw = (now: number) => {
      frame = requestAnimationFrame(draw);
      if (now - last < FRAME_MS) return;
      last = now;
      const width = Math.ceil(element.clientWidth / PIXEL);
      const height = Math.ceil(element.clientHeight / PIXEL);
      if (element.width !== width || element.height !== height) {
        element.width = width;
        element.height = height;
        gl.viewport(0, 0, width, height);
      }
      paint.forEach((color, i) =>
        color.forEach((value, j) => {
          color[j] = value + (target.current[i][j] - value) * 0.08;
        }),
      );
      gl.uniform2f(uniforms.size, width, height);
      gl.uniform1f(uniforms.time, still.matches ? 0 : now / 1000);
      gl.uniform3fv(uniforms.dark, paint[0]);
      gl.uniform3fv(uniforms.bright, paint[1]);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, []);

  return <canvas ref={canvas} className={styles.swirl} aria-hidden="true" />;
}
