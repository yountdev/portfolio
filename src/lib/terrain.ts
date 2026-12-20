const peaks = [
  [0.12, -0.28, 238, 0.22],
  [-0.56, -0.18, 146, 0.18],
  [0.58, 0.08, 140, 0.18],
  [-0.16, 0.36, 106, 0.19],
  [0.22, 0.66, 62, 0.15],
  [-0.64, 0.42, 84, 0.15],
] as const;

const VIEW_W = 720;
const VIEW_H = 560;
const H_SCALE = 285;
const Y_PIVOT = 0.34;
const BASE_YAW = -0.175;
const BASE_PITCH = 0.56;
const MAX_YAW = 0.24;
const MAX_PITCH = 0.14;
const CAM_DIST = 5.6;
const PROJ_SCALE = 282;
const CENTER_X = 360;
const CENTER_Y = 244;

function elevation(x: number, z: number) {
  let h = 0;
  for (const [px, pz, height, spread] of peaks) {
    const d = ((x - px) ** 2 + (z - pz) ** 2) / spread ** 2;
    h += height * Math.exp(-d / 2);
  }
  const ridge =
    Math.sin(x * 17 + Math.sin(z * 14)) * Math.cos(z * 12) +
    0.48 * Math.cos(31 * x - 19 * z) +
    0.24 * Math.sin(61 * x + 43 * z);
  return h + Math.min(15, h * 0.22) * ridge;
}

interface GridPoint {
  x: number;
  y: number;
  z: number;
  h: number;
  col: number;
  index: number;
}

interface TerrainData {
  rows: GridPoint[][];
  vertexCount: number;
}

let cachedTerrainData: TerrainData | null = null;

function getTerrainData(): TerrainData {
  if (cachedTerrainData) return cachedTerrainData;
  let vertexCount = 0;
  const rows: GridPoint[][] = Array.from({ length: 111 }, (_, i) => {
    const z = i / 55 - 1;
    const edge = Math.floor(100 * (1 - Math.abs(z) * 0.56));
    return Array.from({ length: 2 * edge + 1 }, (_, j) => {
      const col = j - edge;
      const x = col / 100;
      const h = elevation(x, z);
      return { x, y: h / H_SCALE, z, h, col, index: vertexCount++ };
    });
  });
  cachedTerrainData = { rows, vertexCount };
  return cachedTerrainData;
}

function projectPoint(
  x: number,
  y: number,
  z: number,
  yaw: number,
  pitch: number,
): [number, number] {
  const cy = Math.cos(yaw);
  const sy = Math.sin(yaw);
  const cp = Math.cos(pitch);
  const sp = Math.sin(pitch);
  const rx = x * cy - z * sy;
  const rz = x * sy + z * cy;
  const ry = y - Y_PIVOT;
  const camY = ry * cp - rz * sp;
  const camZ = ry * sp + rz * cp;
  const persp = CAM_DIST / (CAM_DIST - camZ);
  return [
    CENTER_X + rx * PROJ_SCALE * persp,
    CENTER_Y - camY * PROJ_SCALE * persp,
  ];
}

// Exact critically damped spring, with time in milliseconds.
class Axis {
  position = 0;
  target = 0;
  velocity = 0;

  get moving() {
    return (
      Math.abs(this.position - this.target) > 0.0004 ||
      Math.abs(this.velocity) > 0.00001
    );
  }

  step(dt: number) {
    const rate = 1 / 105;
    const decay = Math.exp(-rate * dt);
    const offset = this.position - this.target;
    const impulse = (this.velocity + rate * offset) * dt;
    this.position = this.target + (offset + impulse) * decay;
    this.velocity = (this.velocity - rate * impulse) * decay;
    if (!this.moving) {
      this.position = this.target;
      this.velocity = 0;
    }
  }

  reset() {
    this.position = this.target = this.velocity = 0;
  }
}

interface Renderer {
  resize(width: number, height: number): void;
  render(mode: string, yaw: number, pitch: number): void;
  dispose(releaseContext?: boolean): void;
}

const PROJ_GLSL = `
const float Y_PIVOT = ${Y_PIVOT.toFixed(4)};
const float CAM_DIST = ${CAM_DIST.toFixed(4)};
const float PROJ_SCALE = ${PROJ_SCALE.toFixed(4)};
const float CENTER_X = ${CENTER_X.toFixed(4)};
const float CENTER_Y = ${CENTER_Y.toFixed(4)};

vec4 project3D(vec3 p, float yaw, float pitch, out float screenY) {
  float cy = cos(yaw), sy = sin(yaw);
  float cp = cos(pitch), sp = sin(pitch);
  float rx = p.x * cy - p.z * sy;
  float rz = p.x * sy + p.z * cy;
  float ry = p.y - Y_PIVOT;
  float camY = ry * cp - rz * sp;
  float camZ = ry * sp + rz * cp;
  float w = CAM_DIST - camZ;
  float persp = CAM_DIST / w;
  float sx = CENTER_X + rx * PROJ_SCALE * persp;
  screenY = CENTER_Y - camY * PROJ_SCALE * persp;
  float ndcX = (sx / 360.0) - 1.0;
  float ndcY = 1.0 - (screenY / 280.0);
  float ndcZ = -camZ / 3.0;
  return vec4(ndcX * w, ndcY * w, ndcZ * w, w);
}
`;

const PALETTE_GLSL = `
vec3 terrainColor(float sy) {
  float t = clamp((sy - 50.0) / 460.0, 0.0, 1.0);
  vec3 c0 = vec3(0.9451, 1.0000, 0.6706);
  vec3 c1 = vec3(0.7608, 0.9843, 0.2118);
  vec3 c2 = vec3(0.2745, 0.3412, 0.1961);
  if (t < 0.55) {
    return mix(c0, c1, t / 0.55);
  }
  return mix(c1, c2, (t - 0.55) / 0.45);
}
`;

function compileShader(
  gl: WebGL2RenderingContext,
  type: number,
  source: string,
) {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

function linkProgram(
  gl: WebGL2RenderingContext,
  vsSource: string,
  fsSource: string,
) {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vsSource);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSource);
  if (!vs || !fs) {
    if (vs) gl.deleteShader(vs);
    if (fs) gl.deleteShader(fs);
    return null;
  }
  const program = gl.createProgram();
  if (!program) {
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    return null;
  }
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program);
    return null;
  }
  return program;
}

interface MeshGeometry {
  positions: Float32Array;
  surfaceIndices: Uint32Array;
  meshRowSegments: Float32Array;
  lineRowSegments: Float32Array;
  ribSegments: Float32Array;
  pointPositions: Float32Array;
  pointCount: number;
}

let cachedGeometry: MeshGeometry | null = null;

function buildGeometry(): MeshGeometry {
  if (cachedGeometry) return cachedGeometry;

  const { rows, vertexCount } = getTerrainData();

  const positions = new Float32Array(vertexCount * 3);
  for (const row of rows) {
    for (const pt of row) {
      const o = pt.index * 3;
      positions[o] = pt.x;
      positions[o + 1] = pt.y;
      positions[o + 2] = pt.z;
    }
  }

  // Triangulate the hexagonal surface for depth-buffer occlusion.
  const surface: number[] = [];
  for (let r = 0; r < rows.length - 1; r++) {
    const a = rows[r];
    const b = rows[r + 1];
    const edgeA = (a.length - 1) >> 1;
    const edgeB = (b.length - 1) >> 1;
    const minEdge = Math.min(edgeA, edgeB);

    for (let col = -minEdge; col < minEdge; col++) {
      const i00 = a[col + edgeA].index;
      const i10 = a[col + 1 + edgeA].index;
      const i01 = b[col + edgeB].index;
      const i11 = b[col + 1 + edgeB].index;
      surface.push(i00, i01, i10, i10, i01, i11);
    }

    if (edgeB > edgeA) {
      const leftA = a[0].index;
      for (let col = -edgeB; col < -edgeA; col++) {
        surface.push(leftA, b[col + edgeB].index, b[col + 1 + edgeB].index);
      }
      const rightA = a[a.length - 1].index;
      for (let col = edgeA; col < edgeB; col++) {
        surface.push(rightA, b[col + edgeB].index, b[col + 1 + edgeB].index);
      }
    } else if (edgeA > edgeB) {
      const leftB = b[0].index;
      for (let col = -edgeA; col < -edgeB; col++) {
        surface.push(a[col + edgeA].index, leftB, a[col + 1 + edgeA].index);
      }
      const rightB = b[b.length - 1].index;
      for (let col = edgeB; col < edgeA; col++) {
        surface.push(a[col + edgeA].index, rightB, a[col + 1 + edgeA].index);
      }
    }
  }

  // Spaced horizontal rows for Mesh (architectural lattice) and Lines (bold ridgelines).
  const meshRowSegs: number[] = [];
  const lineRowSegs: number[] = [];
  const sampledPoints: number[] = [];

  for (let r = 0; r < rows.length; r++) {
    const row = rows[r];
    const isMeshRow = r % 3 === 0 || r === rows.length - 1;
    const isLineRow = r % 2 === 0;
    const edge = (row.length - 1) >> 1;

    if (isMeshRow) {
      for (let j = 0; j < row.length - 1; j++) {
        const p0 = row[j];
        const p1 = row[j + 1];
        meshRowSegs.push(p0.x, p0.y, p0.z, p1.x, p1.y, p1.z);
      }
    }

    if (isLineRow) {
      for (let j = 0; j < row.length - 1; j++) {
        const p0 = row[j];
        const p1 = row[j + 1];
        lineRowSegs.push(p0.x, p0.y, p0.z, p1.x, p1.y, p1.z);
      }
      for (let j = 0; j < row.length; j++) {
        const col = j - edge;
        if (col % 3 !== 0) continue;
        const pt = row[j];
        sampledPoints.push(pt.x, pt.y, pt.z);
      }
    }
  }

  // Longitudinal cross-ribs (every 6th column) for open 3D quad lattice in Mesh mode.
  const ribSegs: number[] = [];
  for (let r = 1; r < rows.length; r++) {
    const prev = rows[r - 1];
    const curr = rows[r];
    const prevEdge = (prev.length - 1) >> 1;
    const currEdge = (curr.length - 1) >> 1;
    for (let j = 0; j < curr.length; j++) {
      const col = j - currEdge;
      if (col % 6 !== 0) continue;
      const upIdx = col + prevEdge;
      if (upIdx >= 0 && upIdx < prev.length) {
        const p0 = curr[j];
        const p1 = prev[upIdx];
        ribSegs.push(p0.x, p0.y, p0.z, p1.x, p1.y, p1.z);
      }
    }
  }

  cachedGeometry = {
    positions,
    surfaceIndices: new Uint32Array(surface),
    meshRowSegments: new Float32Array(meshRowSegs),
    lineRowSegments: new Float32Array(lineRowSegs),
    ribSegments: new Float32Array(ribSegs),
    pointPositions: new Float32Array(sampledPoints),
    pointCount: sampledPoints.length / 3,
  };
  return cachedGeometry;
}

function createWebGLRenderer(canvas: HTMLCanvasElement): Renderer | null {
  const gl = canvas.getContext("webgl2", {
    antialias: true,
    alpha: false,
    depth: true,
    powerPreference: "high-performance",
  });
  if (!gl || gl.isContextLost()) return null;

  const surfaceProg = linkProgram(
    gl,
    `#version 300 es
    in vec3 aPos;
    uniform float uYaw;
    uniform float uPitch;
    ${PROJ_GLSL}
    void main() {
      float sy;
      gl_Position = project3D(aPos, uYaw, uPitch, sy);
    }`,
    `#version 300 es
    precision highp float;
    out vec4 fragColor;
    void main() {
      fragColor = vec4(0.0392, 0.0392, 0.0392, 1.0);
    }`,
  );

  const lineProg = linkProgram(
    gl,
    `#version 300 es
    in vec2 aQuad;
    in vec3 aPosA;
    in vec3 aPosB;
    uniform float uYaw;
    uniform float uPitch;
    uniform vec2 uResolution;
    uniform float uHalfWidth;
    out float vEdge;
    out float vScreenY;
    ${PROJ_GLSL}
    void main() {
      float syA, syB;
      vec4 clipA = project3D(aPosA, uYaw, uPitch, syA);
      vec4 clipB = project3D(aPosB, uYaw, uPitch, syB);
      vec3 ndcA = clipA.xyz / clipA.w;
      vec3 ndcB = clipB.xyz / clipB.w;
      vec2 pixA = (ndcA.xy * 0.5 + 0.5) * uResolution;
      vec2 pixB = (ndcB.xy * 0.5 + 0.5) * uResolution;
      vec2 delta = pixB - pixA;
      float len = length(delta);
      vec2 dir = len > 1e-4 ? delta / len : vec2(1.0, 0.0);
      vec2 normal = vec2(-dir.y, dir.x);
      float expand = uHalfWidth + 0.75;
      float cap = (aQuad.x * 2.0 - 1.0) * (uHalfWidth * 0.45);
      vec3 ndc = mix(ndcA, ndcB, aQuad.x);
      vec2 offsetPx = normal * (aQuad.y * expand) + dir * cap;
      vec2 ndcOffset = (offsetPx / uResolution) * 2.0;
      gl_Position = vec4(ndc.xy + ndcOffset, ndc.z - 0.0024, 1.0);
      vEdge = aQuad.y * expand;
      vScreenY = mix(syA, syB, aQuad.x);
    }`,
    `#version 300 es
    precision highp float;
    uniform float uHalfWidth;
    uniform float uAlpha;
    in float vEdge;
    in float vScreenY;
    out vec4 fragColor;
    ${PALETTE_GLSL}
    void main() {
      float aa = 1.0 - smoothstep(uHalfWidth - 0.55, uHalfWidth + 0.55, abs(vEdge));
      float a = uAlpha * aa;
      if (a <= 0.004) discard;
      fragColor = vec4(terrainColor(vScreenY), a);
    }`,
  );

  const pointProg = linkProgram(
    gl,
    `#version 300 es
    in vec3 aPos;
    uniform float uYaw;
    uniform float uPitch;
    uniform float uPointSize;
    out float vScreenY;
    ${PROJ_GLSL}
    void main() {
      vec4 clip = project3D(aPos, uYaw, uPitch, vScreenY);
      clip.z -= 0.0024 * clip.w;
      gl_Position = clip;
      gl_PointSize = uPointSize;
    }`,
    `#version 300 es
    precision highp float;
    in float vScreenY;
    out vec4 fragColor;
    ${PALETTE_GLSL}
    void main() {
      fragColor = vec4(terrainColor(vScreenY), 1.0);
    }`,
  );

  if (!surfaceProg || !lineProg || !pointProg) {
    if (surfaceProg) gl.deleteProgram(surfaceProg);
    if (lineProg) gl.deleteProgram(lineProg);
    if (pointProg) gl.deleteProgram(pointProg);
    return null;
  }

  const geo = buildGeometry();

  const posBuf = gl.createBuffer();
  const idxBuf = gl.createBuffer();
  const quadBuf = gl.createBuffer();
  const meshRowBuf = gl.createBuffer();
  const lineRowBuf = gl.createBuffer();
  const ribSegBuf = gl.createBuffer();
  const pointPosBuf = gl.createBuffer();
  const surfaceVao = gl.createVertexArray();
  const pointVao = gl.createVertexArray();
  const meshRowVao = gl.createVertexArray();
  const lineRowVao = gl.createVertexArray();
  const ribVao = gl.createVertexArray();

  if (
    !posBuf ||
    !idxBuf ||
    !quadBuf ||
    !meshRowBuf ||
    !lineRowBuf ||
    !ribSegBuf ||
    !pointPosBuf ||
    !surfaceVao ||
    !pointVao ||
    !meshRowVao ||
    !lineRowVao ||
    !ribVao
  ) {
    if (posBuf) gl.deleteBuffer(posBuf);
    if (idxBuf) gl.deleteBuffer(idxBuf);
    if (quadBuf) gl.deleteBuffer(quadBuf);
    if (meshRowBuf) gl.deleteBuffer(meshRowBuf);
    if (lineRowBuf) gl.deleteBuffer(lineRowBuf);
    if (ribSegBuf) gl.deleteBuffer(ribSegBuf);
    if (pointPosBuf) gl.deleteBuffer(pointPosBuf);
    if (surfaceVao) gl.deleteVertexArray(surfaceVao);
    if (pointVao) gl.deleteVertexArray(pointVao);
    if (meshRowVao) gl.deleteVertexArray(meshRowVao);
    if (lineRowVao) gl.deleteVertexArray(lineRowVao);
    if (ribVao) gl.deleteVertexArray(ribVao);
    gl.deleteProgram(surfaceProg);
    gl.deleteProgram(lineProg);
    gl.deleteProgram(pointProg);
    return null;
  }

  gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
  gl.bufferData(gl.ARRAY_BUFFER, geo.positions, gl.STATIC_DRAW);

  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuf);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, geo.surfaceIndices, gl.STATIC_DRAW);

  const quadVerts = new Float32Array([0, -1, 1, -1, 1, 1, 0, -1, 1, 1, 0, 1]);
  gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
  gl.bufferData(gl.ARRAY_BUFFER, quadVerts, gl.STATIC_DRAW);

  gl.bindBuffer(gl.ARRAY_BUFFER, meshRowBuf);
  gl.bufferData(gl.ARRAY_BUFFER, geo.meshRowSegments, gl.STATIC_DRAW);

  gl.bindBuffer(gl.ARRAY_BUFFER, lineRowBuf);
  gl.bufferData(gl.ARRAY_BUFFER, geo.lineRowSegments, gl.STATIC_DRAW);

  gl.bindBuffer(gl.ARRAY_BUFFER, ribSegBuf);
  gl.bufferData(gl.ARRAY_BUFFER, geo.ribSegments, gl.STATIC_DRAW);

  gl.bindBuffer(gl.ARRAY_BUFFER, pointPosBuf);
  gl.bufferData(gl.ARRAY_BUFFER, geo.pointPositions, gl.STATIC_DRAW);

  // Surface VAO
  gl.bindVertexArray(surfaceVao);
  gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
  const surfPosLoc = gl.getAttribLocation(surfaceProg, "aPos");
  gl.enableVertexAttribArray(surfPosLoc);
  gl.vertexAttribPointer(surfPosLoc, 3, gl.FLOAT, false, 0, 0);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuf);

  // Points VAO (subsampled LiDAR cloud)
  gl.bindVertexArray(pointVao);
  gl.bindBuffer(gl.ARRAY_BUFFER, pointPosBuf);
  const ptPosLoc = gl.getAttribLocation(pointProg, "aPos");
  gl.enableVertexAttribArray(ptPosLoc);
  gl.vertexAttribPointer(ptPosLoc, 3, gl.FLOAT, false, 0, 0);

  // Instanced line VAO helper
  const lineQuadLoc = gl.getAttribLocation(lineProg, "aQuad");
  const lineALoc = gl.getAttribLocation(lineProg, "aPosA");
  const lineBLoc = gl.getAttribLocation(lineProg, "aPosB");
  const setupLineVao = (vao: WebGLVertexArrayObject, segBuf: WebGLBuffer) => {
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
    gl.enableVertexAttribArray(lineQuadLoc);
    gl.vertexAttribPointer(lineQuadLoc, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, segBuf);
    gl.enableVertexAttribArray(lineALoc);
    gl.vertexAttribPointer(lineALoc, 3, gl.FLOAT, false, 24, 0);
    gl.vertexAttribDivisor(lineALoc, 1);
    gl.enableVertexAttribArray(lineBLoc);
    gl.vertexAttribPointer(lineBLoc, 3, gl.FLOAT, false, 24, 12);
    gl.vertexAttribDivisor(lineBLoc, 1);
  };
  setupLineVao(meshRowVao, meshRowBuf);
  setupLineVao(lineRowVao, lineRowBuf);
  setupLineVao(ribVao, ribSegBuf);
  gl.bindVertexArray(null);

  const surfYaw = gl.getUniformLocation(surfaceProg, "uYaw");
  const surfPitch = gl.getUniformLocation(surfaceProg, "uPitch");
  const lineYaw = gl.getUniformLocation(lineProg, "uYaw");
  const linePitch = gl.getUniformLocation(lineProg, "uPitch");
  const lineRes = gl.getUniformLocation(lineProg, "uResolution");
  const lineHalfW = gl.getUniformLocation(lineProg, "uHalfWidth");
  const lineAlpha = gl.getUniformLocation(lineProg, "uAlpha");
  const ptYaw = gl.getUniformLocation(pointProg, "uYaw");
  const ptPitch = gl.getUniformLocation(pointProg, "uPitch");
  const ptSize = gl.getUniformLocation(pointProg, "uPointSize");

  const surfaceIndexCount = geo.surfaceIndices.length;
  const meshRowSegCount = geo.meshRowSegments.length / 6;
  const lineRowSegCount = geo.lineRowSegments.length / 6;
  const ribSegCount = geo.ribSegments.length / 6;
  const pointCount = geo.pointCount;

  let width = canvas.width || 1;
  let height = canvas.height || 1;

  gl.clearColor(10 / 255, 10 / 255, 10 / 255, 1);
  gl.enable(gl.DEPTH_TEST);
  gl.depthFunc(gl.LEQUAL);
  gl.enable(gl.POLYGON_OFFSET_FILL);
  gl.polygonOffset(1.5, 2.0);
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

  return {
    resize(w: number, h: number) {
      width = Math.max(1, w);
      height = Math.max(1, h);
      canvas.width = width;
      canvas.height = height;
      gl.viewport(0, 0, width, height);
    },
    render(mode: string, yaw: number, pitch: number) {
      if (gl.isContextLost()) return;
      gl.depthMask(true);
      gl.disable(gl.BLEND);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

      // Pass 1: solid dark terrain surface for hidden-surface occlusion.
      gl.useProgram(surfaceProg);
      gl.uniform1f(surfYaw, yaw);
      gl.uniform1f(surfPitch, pitch);
      gl.bindVertexArray(surfaceVao);
      gl.drawElements(gl.TRIANGLES, surfaceIndexCount, gl.UNSIGNED_INT, 0);

      // Pass 2: visible lines, mesh, or points tested against the depth buffer.
      gl.depthMask(false);
      gl.enable(gl.BLEND);

      if (mode === "Points") {
        gl.useProgram(pointProg);
        gl.uniform1f(ptYaw, yaw);
        gl.uniform1f(ptPitch, pitch);
        gl.uniform1f(ptSize, Math.max(2.4, 2.65 * (width / VIEW_W)));
        gl.bindVertexArray(pointVao);
        gl.drawArrays(gl.POINTS, 0, pointCount);
      } else if (mode === "Mesh") {
        gl.useProgram(lineProg);
        gl.uniform1f(lineYaw, yaw);
        gl.uniform1f(linePitch, pitch);
        gl.uniform2f(lineRes, width, height);
        gl.uniform1f(lineHalfW, 0.62 * (width / VIEW_W));

        gl.uniform1f(lineAlpha, 0.72);
        gl.bindVertexArray(ribVao);
        gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, ribSegCount);

        gl.uniform1f(lineAlpha, 0.92);
        gl.bindVertexArray(meshRowVao);
        gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, meshRowSegCount);
      } else {
        gl.useProgram(lineProg);
        gl.uniform1f(lineYaw, yaw);
        gl.uniform1f(linePitch, pitch);
        gl.uniform2f(lineRes, width, height);
        gl.uniform1f(lineHalfW, 0.84 * (width / VIEW_W));
        gl.uniform1f(lineAlpha, 1.0);
        gl.bindVertexArray(lineRowVao);
        gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, lineRowSegCount);
      }

      gl.bindVertexArray(null);
      gl.depthMask(true);
    },
    dispose(releaseContext = true) {
      gl.bindVertexArray(null);
      gl.bindBuffer(gl.ARRAY_BUFFER, null);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, null);
      gl.useProgram(null);
      gl.deleteBuffer(posBuf);
      gl.deleteBuffer(idxBuf);
      gl.deleteBuffer(quadBuf);
      gl.deleteBuffer(meshRowBuf);
      gl.deleteBuffer(lineRowBuf);
      gl.deleteBuffer(ribSegBuf);
      gl.deleteBuffer(pointPosBuf);
      gl.deleteVertexArray(surfaceVao);
      gl.deleteVertexArray(pointVao);
      gl.deleteVertexArray(meshRowVao);
      gl.deleteVertexArray(lineRowVao);
      gl.deleteVertexArray(ribVao);
      gl.deleteProgram(surfaceProg);
      gl.deleteProgram(lineProg);
      gl.deleteProgram(pointProg);
      if (releaseContext && !gl.isContextLost()) {
        gl.getExtension("WEBGL_lose_context")?.loseContext();
      }
    },
  };
}

function createCanvas2DRenderer(canvas: HTMLCanvasElement): Renderer | null {
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const { rows } = getTerrainData();

  return {
    resize(w: number, h: number) {
      canvas.width = Math.max(1, w);
      canvas.height = Math.max(1, h);
    },
    render(mode: string, yaw: number, pitch: number) {
      const scale = canvas.width / VIEW_W;
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      ctx.clearRect(0, 0, VIEW_W, VIEW_H);
      const light = ctx.createLinearGradient(0, 50, 0, 510);
      light.addColorStop(0, "#f1ffab");
      light.addColorStop(0.55, "#c2fb36");
      light.addColorStop(1, "#465732");
      ctx.strokeStyle = light;
      ctx.fillStyle = "#0a0a0a";
      ctx.lineWidth = 1.15;
      let previous: [number, number][] = [];
      for (let r = 0; r < rows.length; r++) {
        const row = rows[r];
        const line = row.map(({ x, y, z }) =>
          projectPoint(x, y, z, yaw, pitch),
        );
        const offset = (previous.length - line.length) / 2;

        ctx.fillStyle = "#0a0a0a";
        ctx.beginPath();
        for (const [x, y] of line) ctx.lineTo(x, y);
        ctx.lineTo(line[line.length - 1][0], 600);
        ctx.lineTo(line[0][0], 600);
        ctx.fill();

        if (mode === "Points") {
          if (r % 2 === 0) {
            ctx.fillStyle = light;
            const half = Math.floor(line.length / 2);
            for (const [i, [x, y]] of line.entries()) {
              if ((i - half) % 3 === 0) {
                ctx.fillRect(x - 1.1, y - 1.1, 2.2, 2.2);
              }
            }
          }
        } else if (mode === "Mesh") {
          if (r % 3 === 0 || r === rows.length - 1) {
            ctx.lineWidth = 1.2;
            ctx.globalAlpha = 0.92;
            ctx.beginPath();
            for (const [i, [x, y]] of line.entries()) {
              if (i === 0) ctx.moveTo(x, y);
              else ctx.lineTo(x, y);
            }
            ctx.stroke();
          }
          if (previous.length > 0) {
            ctx.lineWidth = 1.1;
            ctx.globalAlpha = 0.72;
            ctx.beginPath();
            const half = Math.floor(line.length / 2);
            line.forEach(([x, y], i) => {
              const up = previous[i + offset];
              if (up && (i - half) % 6 === 0) {
                ctx.moveTo(x, y);
                ctx.lineTo(up[0], up[1]);
              }
            });
            ctx.stroke();
          }
          ctx.globalAlpha = 1;
        } else if (r % 2 === 0) {
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          for (const [i, [x, y]] of line.entries()) {
            if (i === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.stroke();
        }
        previous = line;
      }
    },
    dispose() {},
  };
}

class ProjectMap extends HTMLElement {
  private cleanup?: () => void;

  connectedCallback() {
    this.cleanup?.();
    this.cleanup = undefined;

    let canvas = this.querySelector("canvas");
    if (!canvas) return;
    const scene = canvas.parentElement;
    if (!scene) return;

    // Lazily populate and cache terrain grid data on first mount.
    getTerrainData();

    let renderer = createWebGLRenderer(canvas);
    if (!renderer) {
      // Replace the canvas in case a previous or lost WebGL context was bound.
      const fresh = canvas.cloneNode(true) as HTMLCanvasElement;
      canvas.replaceWith(fresh);
      canvas = fresh;
      renderer = createWebGLRenderer(canvas) ?? createCanvas2DRenderer(canvas);
    }
    if (!renderer) return;
    const targetCanvas: HTMLCanvasElement = canvas;
    let activeRenderer: Renderer = renderer;

    const motion = matchMedia("(prefers-reduced-motion: reduce)");

    const pinLinks = Array.from(
      this.querySelectorAll<HTMLAnchorElement>("[data-pins] a"),
    ).slice(0, peaks.length);

    const pins = pinLinks.flatMap((link, i) => {
      const peak = peaks[i];
      if (!peak) return [];
      const [px, pz] = peak;
      const py = elevation(px, pz) / H_SCALE;
      return [
        {
          link,
          index: i,
          x: px,
          y: py,
          z: pz,
          number: link.dataset.number ?? String(i + 1).padStart(2, "0"),
          title: link.dataset.title ?? link.textContent?.trim() ?? "",
          summary: link.dataset.summary ?? "",
          year: link.dataset.year ?? "",
          href: link.getAttribute("href") ?? "#",
        },
      ];
    });

    const readoutNum = this.querySelector<HTMLElement>("[data-readout-num]");
    const readoutTitle = this.querySelector<HTMLElement>(
      "[data-readout-title]",
    );
    const readoutSummary = this.querySelector<HTMLElement>(
      "[data-readout-summary]",
    );
    const readoutYear = this.querySelector<HTMLElement>("[data-readout-year]");
    const readoutLink = this.querySelector<HTMLAnchorElement>(
      "[data-readout-link]",
    );
    const readoutLinkTitle = this.querySelector<HTMLElement>(
      "[data-readout-link-title]",
    );

    let activeIndex = Math.max(
      0,
      pins.findIndex((p) => p.link.dataset.active === "true"),
    );

    const setActive = (index: number) => {
      const pin = pins[index];
      if (!pin) return;
      activeIndex = index;
      for (const p of pins) {
        if (p.index === index) {
          p.link.dataset.active = "true";
        } else {
          delete p.link.dataset.active;
        }
      }
      if (readoutNum) readoutNum.textContent = pin.number;
      if (readoutTitle) readoutTitle.textContent = pin.title;
      if (readoutSummary) {
        const desc = pin.summary ? ` — ${pin.summary}` : "";
        readoutSummary.textContent = `${pin.number}: ${pin.title} (${pin.year})${desc}`;
      }
      if (readoutYear) readoutYear.textContent = pin.year;
      if (readoutLink) {
        readoutLink.href = pin.href;
      }
      if (readoutLinkTitle) {
        readoutLinkTitle.textContent = `${pin.title} `;
      }
    };

    const getMode = () =>
      this.querySelector<HTMLInputElement>(":checked")?.value ?? "Mesh";

    let frame = 0;
    let last = 0;
    let sceneW = VIEW_W;
    let sceneH = VIEW_H;
    let lastW = 0;
    let lastH = 0;
    let inView = false;
    let trackingMouse = false;
    let lastInteractionType = "mouse";
    let touchDrag: {
      pointerId: number;
      startX: number;
      startY: number;
      startYaw: number;
      startPitch: number;
      dragging: boolean;
    } | null = null;
    const yaw = new Axis();
    const pitch = new Axis();

    const render = () => {
      const currentYaw = BASE_YAW + yaw.position * MAX_YAW;
      const currentPitch = BASE_PITCH + pitch.position * MAX_PITCH;
      activeRenderer.render(getMode(), currentYaw, currentPitch);

      const sxScale = sceneW / VIEW_W;
      const syScale = sceneH / VIEW_H;
      const topPad = Math.min(120, sceneH * 0.36);
      const edgePad = Math.min(115, sceneW * 0.34);
      for (const { link, x, y, z } of pins) {
        const [sx, sy] = projectPoint(x, y, z, currentYaw, currentPitch);
        const px = sx * sxScale;
        const py = sy * syScale;
        link.style.transform = `translate3d(${px.toFixed(2)}px,${py.toFixed(2)}px,0) translate(-50%,-100%)`;

        const vAlign = py < topPad ? "side" : "";
        if (vAlign) {
          if (link.dataset.vAlign !== vAlign) link.dataset.vAlign = vAlign;
        } else if (link.dataset.vAlign !== undefined) {
          delete link.dataset.vAlign;
        }

        const hAlign =
          px < edgePad ? "left" : px > sceneW - edgePad ? "right" : "";
        if (hAlign) {
          if (link.dataset.hAlign !== hAlign) link.dataset.hAlign = hAlign;
        } else if (link.dataset.hAlign !== undefined) {
          delete link.dataset.hAlign;
        }
      }
    };

    const animate = (now: number) => {
      const dt = Math.min(50, Math.max(0, now - last));
      last = now;
      yaw.step(dt);
      pitch.step(dt);
      render();
      frame = yaw.moving || pitch.moving ? requestAnimationFrame(animate) : 0;
    };

    const aim = (tx: number, ty: number) => {
      if (!inView || document.hidden) return;
      yaw.target = tx;
      pitch.target = ty;
      if (!frame && (yaw.moving || pitch.moving)) {
        last = performance.now();
        frame = requestAnimationFrame(animate);
      }
    };

    const reset = () => {
      cancelAnimationFrame(frame);
      frame = 0;
      touchDrag = null;
      const needsRender = yaw.position !== 0 || pitch.position !== 0;
      yaw.reset();
      pitch.reset();
      if (needsRender) render();
    };

    const follow = (event: PointerEvent) => {
      if (!inView || document.hidden || motion.matches) return;
      if (event.pointerType !== "mouse") return;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      if (vw <= 0 || vh <= 0) return;
      const nx = Math.max(-1, Math.min(1, (2 * event.clientX) / vw - 1));
      const ny = Math.max(-1, Math.min(1, (2 * event.clientY) / vh - 1));
      aim(nx, -ny);
    };

    const setTracking = (active: boolean) => {
      const shouldTrack = active && !document.hidden && !motion.matches;
      if (shouldTrack === trackingMouse) return;
      trackingMouse = shouldTrack;
      if (shouldTrack) {
        window.addEventListener("pointermove", follow, { signal });
      } else {
        window.removeEventListener("pointermove", follow);
      }
    };

    const center = () => {
      if (!inView || document.hidden) {
        reset();
        return;
      }
      aim(0, 0);
    };

    const syncSize = () => {
      const rect = scene.getBoundingClientRect();
      if (rect.width <= 0) return;
      sceneW = rect.width;
      sceneH = rect.height || (rect.width * VIEW_H) / VIEW_W;
      const dpr = Math.min(devicePixelRatio || 1, 2);
      const w = Math.round(sceneW * dpr);
      const h = Math.round((w * VIEW_H) / VIEW_W);
      if (w === lastW && h === lastH && this.dataset.ready === "true") return;
      lastW = w;
      lastH = h;
      activeRenderer.resize(w, h);
      render();
      if (this.dataset.ready !== "true") {
        this.dataset.ready = "true";
      }
    };

    const resize = new ResizeObserver(syncSize);
    resize.observe(scene);
    syncSize();

    const visibilityObserver = new IntersectionObserver(
      (entries) => {
        const visible = entries.some((entry) => entry.isIntersecting);
        if (visible === inView) return;
        inView = visible;
        setTracking(visible);
        if (!visible) reset();
      },
      { threshold: 0 },
    );
    visibilityObserver.observe(scene);

    const onVisibilityChange = () => {
      if (document.hidden) {
        setTracking(false);
        reset();
      } else {
        setTracking(inView);
      }
    };

    const onMotionChange = () => {
      setTracking(inView);
      reset();
    };

    const onCanvasPointerDown = (event: PointerEvent) => {
      if (motion.matches || event.pointerType !== "touch") return;
      touchDrag = {
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        startYaw: yaw.target,
        startPitch: pitch.target,
        dragging: false,
      };
    };

    const onTouchDragMove = (event: PointerEvent) => {
      if (!touchDrag || event.pointerId !== touchDrag.pointerId) return;
      if (motion.matches) {
        touchDrag = null;
        return;
      }
      const dx = event.clientX - touchDrag.startX;
      const dy = event.clientY - touchDrag.startY;
      if (!touchDrag.dragging) {
        if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return;
        if (Math.abs(dy) > Math.abs(dx) * 1.15) {
          touchDrag = null;
          return;
        }
        touchDrag.dragging = true;
      }
      const nextYaw = Math.max(
        -1,
        Math.min(1, touchDrag.startYaw + dx / Math.max(120, sceneW * 0.45)),
      );
      const nextPitch = Math.max(
        -0.7,
        Math.min(
          0.7,
          touchDrag.startPitch - (dy / Math.max(120, sceneH * 0.7)) * 0.45,
        ),
      );
      aim(nextYaw, nextPitch);
    };

    const onTouchDragEnd = (event: PointerEvent) => {
      if (touchDrag && event.pointerId === touchDrag.pointerId) {
        touchDrag = null;
      }
    };

    const onContextRestored = () => {
      const next = createWebGLRenderer(targetCanvas);
      if (!next) return;
      activeRenderer.dispose(false);
      activeRenderer = next;
      lastW = 0;
      lastH = 0;
      syncSize();
    };

    const controller = new AbortController();
    const { signal } = controller;

    this.addEventListener("change", render, { signal });
    this.addEventListener(
      "keydown",
      () => {
        lastInteractionType = "keyboard";
      },
      { signal },
    );

    for (const pin of pins) {
      pin.link.addEventListener(
        "pointerdown",
        (event) => {
          lastInteractionType = event.pointerType || "mouse";
        },
        { signal },
      );
      pin.link.addEventListener(
        "pointerenter",
        (event) => {
          if (event.pointerType === "mouse") {
            lastInteractionType = "mouse";
            setActive(pin.index);
          }
        },
        { signal },
      );
      pin.link.addEventListener(
        "focus",
        () => {
          if (lastInteractionType !== "touch") {
            setActive(pin.index);
          }
        },
        { signal },
      );
      pin.link.addEventListener(
        "click",
        (event) => {
          const pointerType =
            "pointerType" in event && typeof event.pointerType === "string"
              ? event.pointerType
              : "";
          const isKeyboardClick = event.detail === 0;
          const isTouch =
            !isKeyboardClick &&
            (pointerType === "touch" ||
              (pointerType === "" && lastInteractionType === "touch"));

          if (isTouch && pin.index !== activeIndex) {
            event.preventDefault();
            setActive(pin.index);
          }
        },
        { signal },
      );
    }

    targetCanvas.addEventListener("pointerdown", onCanvasPointerDown, {
      signal,
    });
    window.addEventListener("pointermove", onTouchDragMove, { signal });
    window.addEventListener("pointerup", onTouchDragEnd, { signal });
    window.addEventListener("pointercancel", onTouchDragEnd, { signal });
    document.documentElement.addEventListener("pointerleave", center, {
      signal,
    });
    window.addEventListener("blur", center, { signal });
    document.addEventListener("visibilitychange", onVisibilityChange, {
      signal,
    });
    motion.addEventListener("change", onMotionChange, { signal });
    targetCanvas.addEventListener(
      "webglcontextlost",
      (event) => event.preventDefault(),
      { signal },
    );
    targetCanvas.addEventListener("webglcontextrestored", onContextRestored, {
      signal,
    });

    this.cleanup = () => {
      setTracking(false);
      controller.abort();
      cancelAnimationFrame(frame);
      frame = 0;
      resize.disconnect();
      visibilityObserver.disconnect();
      activeRenderer.dispose(true);
    };
  }

  disconnectedCallback() {
    this.cleanup?.();
    this.cleanup = undefined;
    delete this.dataset.ready;
  }
}

if (!customElements.get("project-map")) {
  customElements.define("project-map", ProjectMap);
}
