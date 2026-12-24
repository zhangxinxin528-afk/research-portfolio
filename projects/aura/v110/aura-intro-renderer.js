// Visual renderer adapted from the user-provided aura-intro.html.
export function renderAura(canvas) {

  /* ================= 可调参数 ================= */
  const CONFIG = {
    areaRatio: 1 / 12,        // 字母整体（外接矩形）占屏幕面积的比例
    maxWidthRatio: 0.86,      // 窄屏上字母最多占屏幕宽度的比例

    delay: 0.45,              // 开场全黑停留（秒）
    revealDuration: 1.7,      // 从黑暗中被照亮的时长（秒）
    sweepStart: 1.55,         // 高光开始扫过的时间点（秒）
    sweepDuration: 1.15,      // 高光扫过一次的时长（秒），越小越快
    sweepStrength: 1.0,       // 高光强度

    bevel: 0.09,              // 倒角宽度（相对字高），越大越圆润
    dispersion: 0.08,         // 色散：边缘橙/蓝彩边的明显程度
    warmLight: '#ffb07a',     // 左侧暖色光
    coolLight: '#84b4ff',     // 右侧冷色光
    metalTint: '#eef0f4',     // 金属本身的颜色
    glow: 0.11,               // 字母外围辉光
    tilt: 0.18,               // 跟随鼠标时反光移动的幅度
    exposure: 1.0             // 整体曝光
  };

  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, premultipliedAlpha: false });
  if (!gl) return null;
  const events = new AbortController();
  /* ================= 字形轮廓 ================= */
  const DEG = Math.PI / 180;
  function arc(cx, cy, r, a0, a1) {
    const n = Math.max(2, Math.ceil(Math.abs(a1 - a0) / DEG));
    const pts = [];
    for (let i = 0; i <= n; i++) {
      const a = a0 + (a1 - a0) * (i / n);
      pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
    }
    return pts;
  }
  function join() {
    const out = [];
    for (let k = 0; k < arguments.length; k++) {
      arguments[k].forEach(function (p) {
        const last = out[out.length - 1];
        if (!last || Math.hypot(last[0] - p[0], last[1] - p[1]) > 1e-7) out.push(p);
      });
    }
    const f = out[0], l = out[out.length - 1];
    if (Math.hypot(f[0] - l[0], f[1] - l[1]) < 1e-7) out.pop();
    return out;
  }

  // 字高 = 1。所有曲线都是真正的圆弧，保证倒角反光连续
  const GLYPHS = {
    A: {
      outer: [[0, 0], [0.34, 1], [0.68, 1], [1.02, 0], [0.73, 0], [0.6722, 0.17], [0.3478, 0.17], [0.29, 0]],
      holes: [[[0.4158, 0.37], [0.6242, 0.37], [0.51, 0.647]]]
    },
    U: {
      outer: join([[0, 1]], arc(0.46, 0.46, 0.46, Math.PI, 2 * Math.PI), [[0.92, 1], [0.62, 1]],
        arc(0.46, 0.46, 0.16, 0, -Math.PI), [[0.30, 1]]),
      holes: []
    },
    R: {
      outer: join([[0, 0], [0, 1], [0.54, 1]], arc(0.54, 0.70, 0.30, Math.PI / 2, -Math.PI / 3),
        [[0.92, 0], [0.61, 0], [0.41, 0.33], [0.29, 0.33], [0.29, 0]]),
      holes: [join([[0.29, 0.56], [0.29, 0.78], [0.52, 0.78]], arc(0.52, 0.67, 0.11, Math.PI / 2, -Math.PI / 2))]
    }
  };
  const LAYOUT = [['A', 0], ['U', 1.07], ['R', 2.09], ['A', 3.06]];

  function signedArea(pts) {
    let a = 0;
    for (let i = 0, n = pts.length; i < n; i++) {
      const p = pts[i], q = pts[(i + 1) % n];
      a += p[0] * q[1] - q[0] * p[1];
    }
    return a / 2;
  }

  // 在每个拐角处插入真正的圆弧圆角（外凸角半径 ≥ 倒角宽度，避免倒角出现折痕）
  function fillet(pts, rConvex, rConcave) {
    const n = pts.length, out = [];
    for (let i = 0; i < n; i++) {
      const p0 = pts[(i - 1 + n) % n], p1 = pts[i], p2 = pts[(i + 1) % n];
      let ux = p1[0] - p0[0], uy = p1[1] - p0[1];
      let wx = p2[0] - p1[0], wy = p2[1] - p1[1];
      const lu = Math.hypot(ux, uy), lw = Math.hypot(wx, wy);
      ux /= lu; uy /= lu; wx /= lw; wy /= lw;
      const cross = ux * wy - uy * wx;
      const phi = Math.acos(Math.max(-1, Math.min(1, ux * wx + uy * wy)));
      if (phi < 8 * DEG) { out.push(p1); continue; }
      const left = cross > 0;                       // 左转 = 实体的外凸角
      let r = left ? rConvex : rConcave;
      let t = r * Math.tan(phi / 2);
      const tMax = 0.5 * Math.min(lu, lw);
      if (t > tMax) { t = tMax; r = t / Math.tan(phi / 2); }
      const t1 = [p1[0] - ux * t, p1[1] - uy * t];
      const t2 = [p1[0] + wx * t, p1[1] + wy * t];
      const nx = left ? -uy : uy, ny = left ? ux : -ux;
      const c = [t1[0] + nx * r, t1[1] + ny * r];
      const a1 = Math.atan2(t1[1] - c[1], t1[0] - c[0]);
      const sweep = left ? phi : -phi;
      const steps = Math.max(2, Math.ceil(phi / (1.5 * DEG)));
      for (let k = 0; k <= steps; k++) {
        const a = a1 + sweep * (k / steps);
        out.push([c[0] + r * Math.cos(a), c[1] + r * Math.sin(a)]);
      }
    }
    return out;
  }

  function buildContours() {
    const rConvex = Math.max(0.08, CONFIG.bevel + 0.008);  // 外凸圆角半径需 ≥ 倒角宽度
    const list = [];
    LAYOUT.forEach(function (item) {
      const g = GLYPHS[item[0]], x = item[1];
      const shift = function (pts) { return pts.map(function (p) { return [p[0] + x, p[1]]; }); };
      let o = shift(g.outer);
      if (signedArea(o) < 0) o.reverse();          // 外轮廓逆时针
      list.push(fillet(o, rConvex, 0.025));
      g.holes.forEach(function (h) {
        let hh = shift(h);
        if (signedArea(hh) > 0) hh.reverse();      // 内孔顺时针 → 实体始终在边的左侧
        list.push(fillet(hh, rConvex, 0.03));
      });
    });
    return list;
  }

  /* ================= 距离场：每个像素到字母边缘的精确距离 ================= */
  function buildFields(S) {
    const contours = buildContours();
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    contours.forEach(function (c) { c.forEach(function (p) {
      minX = Math.min(minX, p[0]); maxX = Math.max(maxX, p[0]);
      minY = Math.min(minY, p[1]); maxY = Math.max(maxY, p[1]);
    }); });
    const M = 0.42;                                   // 留给辉光的边距
    const x0 = minX - M, y0 = minY - M;
    const TW = Math.ceil((maxX - minX + 2 * M) * S), TH = Math.ceil((maxY - minY + 2 * M) * S);

    // 内外判定用的蒙版
    const mc = document.createElement('canvas');
    mc.width = TW; mc.height = TH;
    const mctx = mc.getContext('2d', { willReadFrequently: true });
    mctx.setTransform(S, 0, 0, -S, -x0 * S, TH + y0 * S);
    mctx.beginPath();
    contours.forEach(function (c) {
      mctx.moveTo(c[0][0], c[0][1]);
      for (let i = 1; i < c.length; i++) mctx.lineTo(c[i][0], c[i][1]);
      mctx.closePath();
    });
    mctx.fillStyle = '#fff';
    mctx.fill('evenodd');
    const mask = mctx.getImageData(0, 0, TW, TH).data;

    // 边缘附近逐线段求精确距离，符号取最近边的左右侧
    const RB = CONFIG.bevel + 0.045, RB2 = RB * RB;
    const dist = new Float32Array(TW * TH).fill(RB2);   // 先存距离平方，最后再开方
    const side = new Int8Array(TW * TH);
    const inv = 1 / S;
    contours.forEach(function (c) {
      for (let s = 0, n = c.length; s < n; s++) {
        const ax = c[s][0], ay = c[s][1], bx = c[(s + 1) % n][0], by = c[(s + 1) % n][1];
        const ex = bx - ax, ey = by - ay, ll = ex * ex + ey * ey || 1e-12;
        const i0 = Math.max(0, Math.floor((Math.min(ax, bx) - RB - x0) * S));
        const i1 = Math.min(TW - 1, Math.ceil((Math.max(ax, bx) + RB - x0) * S));
        const j0 = Math.max(0, Math.floor((Math.min(ay, by) - RB - y0) * S));
        const j1 = Math.min(TH - 1, Math.ceil((Math.max(ay, by) + RB - y0) * S));
        for (let j = j0; j <= j1; j++) {
          const py = y0 + (j + 0.5) * inv, row = j * TW;
          for (let i = i0; i <= i1; i++) {
            const px = x0 + (i + 0.5) * inv;
            const qx = px - ax, qy = py - ay;
            let t = (qx * ex + qy * ey) / ll;
            t = t < 0 ? 0 : (t > 1 ? 1 : t);
            const dx = qx - ex * t, dy = qy - ey * t;
            const d2 = dx * dx + dy * dy;
            const k = row + i;
            if (d2 < dist[k]) { dist[k] = d2; side[k] = (ex * qy - ey * qx) > 0 ? 1 : -1; }
          }
        }
      }
    });

    const sdf = new Float32Array(TW * TH);
    for (let j = 0; j < TH; j++) {
      const mrow = (TH - 1 - j) * TW;
      for (let i = 0; i < TW; i++) {
        const k = j * TW + i;
        const sg = side[k] !== 0 ? side[k] : (mask[(mrow + i) * 4 + 3] > 127 ? 1 : -1);
        sdf[k] = sg * Math.sqrt(dist[k]);
      }
    }
    // 另做一份平滑版本专门用来算法线：消除圆弧分段的细微折面和尖角处的倒角折痕
    const soft = new Float32Array(sdf);
    boxBlur(soft, TW, TH, boxRadius(Math.max(1.5, 0.012 * S)));
    const packed = new Float32Array(TW * TH * 2);
    for (let k = 0; k < TW * TH; k++) { packed[k * 2] = sdf[k]; packed[k * 2 + 1] = soft[k]; }

    // 辉光：低分辨率蒙版做高斯模糊
    const q = 4, GW = Math.ceil(TW / q), GH = Math.ceil(TH / q);
    const gc = document.createElement('canvas');
    gc.width = GW; gc.height = GH;
    const gctx = gc.getContext('2d', { willReadFrequently: true });
    gctx.drawImage(mc, 0, 0, GW, GH);
    const gd = gctx.getImageData(0, 0, GW, GH).data;
    const glow = new Float32Array(GW * GH);
    for (let j = 0; j < GH; j++) {
      const srow = (GH - 1 - j) * GW;
      for (let i = 0; i < GW; i++) glow[j * GW + i] = gd[(srow + i) * 4 + 3] / 255;
    }
    boxBlur(glow, GW, GH, boxRadius(0.075 * S / q));

    return {
      sdf: packed, TW: TW, TH: TH, glow: glow, GW: GW, GH: GH,
      x0: x0, y0: y0, S: S,
      w: TW / S, h: TH / S,
      textW: maxX - minX, textH: maxY - minY,
      cx: (minX + maxX) / 2, cy: (minY + maxY) / 2
    };
  }

  // 三次盒式模糊 ≈ 高斯模糊，耗时与半径无关
  function boxRadius(sigma) { return Math.max(1, Math.round((Math.sqrt(4 * sigma * sigma + 1) - 1) / 2)); }
  function boxBlur(data, w, h, r) {
    const tmp = new Float32Array(Math.max(w, h));
    const inv = 1 / (2 * r + 1);
    for (let pass = 0; pass < 3; pass++) {
      for (let j = 0; j < h; j++) {
        const o = j * w;
        let acc = 0;
        for (let t = -r; t <= r; t++) acc += data[o + Math.min(w - 1, Math.max(0, t))];
        for (let i = 0; i < w; i++) {
          tmp[i] = acc * inv;
          acc += data[o + Math.min(w - 1, i + r + 1)] - data[o + Math.max(0, i - r)];
        }
        for (let i = 0; i < w; i++) data[o + i] = tmp[i];
      }
      for (let i = 0; i < w; i++) {
        let acc = 0;
        for (let t = -r; t <= r; t++) acc += data[Math.min(h - 1, Math.max(0, t)) * w + i];
        for (let j = 0; j < h; j++) {
          tmp[j] = acc * inv;
          acc += data[Math.min(h - 1, j + r + 1) * w + i] - data[Math.max(0, j - r) * w + i];
        }
        for (let j = 0; j < h; j++) data[j * w + i] = tmp[j];
      }
    }
  }

  /* ================= 着色器 ================= */
  const VS = `#version 300 es
  in vec2 aPos;
  uniform vec4 uRect;
  out vec2 vUv;
  void main() {
    vUv = aPos;
    gl_Position = vec4(uRect.xy + aPos * uRect.zw, 0.0, 1.0);
  }`;

  const FS = `#version 300 es
  precision highp float;
  in vec2 vUv;
  out vec4 outColor;

  uniform sampler2D uSDF;
  uniform sampler2D uGlow;
  uniform vec2 uTexel;        // 一个纹素的 uv 尺寸
  uniform float uUnit;        // 一个纹素对应的字形单位
  uniform vec2 uArea;         // 纹理覆盖区域（字形单位）
  uniform vec2 uOrigin;       // 纹理左下角（字形单位，已相对文字中心）
  uniform float uCam;         // 相机距离（字形单位）
  uniform float uB;           // 倒角宽度
  uniform float uDisp;
  uniform vec2 uTilt;
  uniform float uReveal;
  uniform float uSweep, uSweepAmt, uBand;
  uniform vec2 uRes;
  uniform float uGlowAmt;
  uniform float uExposure;
  uniform vec3 uWarm, uCool, uTint;

  float sd(vec2 uv) { return texture(uSDF, uv).g; }   // 平滑版本，只用于法线

  // 摄影棚环境：决定金属映出的内容（R 为反射方向，+z 指向观看者身后）
  vec3 env(vec3 R) {
    vec3 c = vec3(0.0);
    float z = R.z;
    vec2 q = R.xy / max(length(R.xy), 1e-4);

    // 观看者身后的大柔光：映在字母正面，上亮下暗，带两道柔和斜向亮带
    float front = smoothstep(0.40, 0.82, z);
    float diag = R.x - 0.55 * R.y;
    float base = 0.18 + 0.72 * smoothstep(-0.16, 0.14, R.y + 0.18 * R.x);
    float s1 = exp(-pow((diag + 0.07) / 0.09, 2.0)) * 0.8;
    float s2 = exp(-pow((diag - 0.18) / 0.12, 2.0)) * 0.45;
    c += front * vec3(base + s1 + s2);

    // 倒角中段：一圈环形光，上方白色、左侧暖、右侧冷、下方较暗
    float ring = smoothstep(0.62, 0.30, z) * smoothstep(-0.80, -0.15, z);
    float top = smoothstep(-0.1, 0.6, q.y);
    float leftW = smoothstep(0.2, 0.85, -q.x);
    float rightW = smoothstep(0.2, 0.85, q.x);
    float bottom = smoothstep(0.3, 0.9, -q.y);
    c += ring * (vec3(2.9) * top + uWarm * 2.4 * leftW + uCool * 2.4 * rightW + vec3(0.6) * bottom);

    // 外缘柔和逆光，与外围辉光衔接，避免出现黑色描边
    c += smoothstep(-0.55, -1.0, z) * vec3(0.42, 0.45, 0.52);

    return c;
  }

  vec3 aces(vec3 x) { return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }

  float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }

  void main() {
    float d = texture(uSDF, vUv).r;                     // 精确距离：决定轮廓与倒角位置
    vec2 grad = vec2(
      sd(vUv + vec2(uTexel.x, 0.0)) - sd(vUv - vec2(uTexel.x, 0.0)),
      sd(vUv + vec2(0.0, uTexel.y)) - sd(vUv - vec2(0.0, uTexel.y))
    ) / (2.0 * uUnit);
    float gl = length(grad);
    vec2 gdir = gl > 1e-4 ? grad / gl : vec2(0.0);

    // 四分之一圆的倒角截面
    float u = clamp(d / uB, 0.0, 1.0);
    float w = 1.0 - u;
    float slope = min(w / sqrt(max(1.0 - w * w, 1e-4)), 14.0);

    vec2 p = uOrigin + vUv * uArea;                      // 相对文字中心的位置
    vec3 V = normalize(vec3(-p, uCam));

    float cx = cos(uTilt.x), sx = sin(uTilt.x), cy = cos(uTilt.y), sy = sin(uTilt.y);
    mat3 rot = mat3(cx, 0.0, -sx,  0.0, 1.0, 0.0,  sx, 0.0, cx) *
               mat3(1.0, 0.0, 0.0,  0.0, cy, sy,  0.0, -sy, cy);

    // 三个通道用略微不同的法线强度采样 → 色散彩边
    vec3 col;
    float facing = 1.0;
    for (int i = 0; i < 3; i++) {
      float k = 1.0 + (float(i) - 1.0) * uDisp;
      vec3 N = normalize(vec3(-gdir * slope * k, 1.0));
      if (i == 1) facing = N.z;
      vec3 R = rot * reflect(-V, N);
      vec3 e = env(R);
      col[i] = e[i];
    }
    col *= uTint;

    // 从黑暗中浮现：越侧向的面（倒角外缘）越先亮
    float thr = facing * 0.7;
    float vis = smoothstep(thr, thr + 0.3, uReveal);
    col *= vis * vis;

    // 斜向扫光：前沿偏暖、后沿偏冷
    float s = (gl_FragCoord.x + (gl_FragCoord.y - uRes.y * 0.5) * 0.4) / uRes.x;
    float bd = (s - uSweep) / uBand;
    float band = exp(-bd * bd);
    vec3 tint = mix(vec3(1.0, 0.78, 0.56), vec3(0.6, 0.8, 1.0), smoothstep(-1.2, 1.2, bd));
    col *= 1.0 + band * uSweepAmt * 2.2 * tint;

    // 抗锯齿边缘
    float aa = max(fwidth(d), 1e-5) * 0.8;
    float alpha = smoothstep(-aa, aa, d);

    // 外围辉光
    float halo = texture(uGlow, vUv).r;
    vec3 glowCol = vec3(0.78, 0.84, 1.0) * halo * uGlowAmt * uReveal * (1.0 + band * uSweepAmt * 0.8);

    vec3 hdr = col * alpha + glowCol * (1.0 - alpha);
    vec3 outc = pow(aces(hdr * uExposure), vec3(1.0 / 2.2));
    outc += (hash(gl_FragCoord.xy) - 0.5) / 255.0;
    outColor = vec4(outc, 1.0);
  }`;

  function compile(type, src) {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh));
    return sh;
  }
  let prog;
  try {
    prog = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]]) {
      const shader = compile(type, source);
      gl.attachShader(prog, shader);
      gl.deleteShader(shader);
    }
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
  } catch (e) {
    gl.deleteProgram(prog);
    return null;
  }
  gl.useProgram(prog);
  const loc = {};
  ['uRect', 'uSDF', 'uGlow', 'uTexel', 'uUnit', 'uArea', 'uOrigin', 'uCam', 'uB', 'uDisp', 'uTilt',
   'uReveal', 'uSweep', 'uSweepAmt', 'uBand', 'uRes', 'uGlowAmt', 'uExposure', 'uWarm', 'uCool', 'uTint']
    .forEach(function (n) { loc[n] = gl.getUniformLocation(prog, n); });

  const vbo = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
  const aPos = gl.getAttribLocation(prog, 'aPos');
  gl.enableVertexAttribArray(aPos);
  gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

  function hexToLinear(hex) {
    const v = parseInt(hex.replace('#', ''), 16);
    return [(v >> 16) & 255, (v >> 8) & 255, v & 255].map(function (c) { return Math.pow(c / 255, 2.2); });
  }

  /* ================= 纹理（按屏幕分辨率生成距离场） ================= */
  const DPR = Math.min(window.devicePixelRatio || 1, 2);
  let F = null, texSDF = null, texGlow = null;

  function makeTexture(unit, data, w, h, two) {
    const t = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, two ? gl.RG16F : gl.R16F, w, h, 0, two ? gl.RG : gl.RED, gl.FLOAT, data);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }

  function textPixelWidth(w, h) {
    const aspect = 4.08;
    return Math.min(Math.sqrt(w * h * CONFIG.areaRatio * aspect), w * CONFIG.maxWidthRatio);
  }

  function ensureFields() {
    const W = Math.max(window.innerWidth, (window.screen && window.screen.width) || 0);
    const H = Math.max(window.innerHeight, (window.screen && window.screen.height) || 0);
    const wanted = Math.min(560, Math.max(220, Math.round(textPixelWidth(W, H) / 4.08 * DPR * 1.1)));
    if (F && F.S >= wanted) return;
    F = buildFields(wanted);
    if (texSDF) gl.deleteTexture(texSDF);
    if (texGlow) gl.deleteTexture(texGlow);
    texSDF = makeTexture(0, F.sdf, F.TW, F.TH, true);
    texGlow = makeTexture(1, F.glow, F.GW, F.GH);
    gl.uniform1i(loc.uSDF, 0);
    gl.uniform1i(loc.uGlow, 1);
    gl.uniform2f(loc.uTexel, 1 / F.TW, 1 / F.TH);
    gl.uniform1f(loc.uUnit, 1 / F.S);
    gl.uniform2f(loc.uArea, F.w, F.h);
    gl.uniform2f(loc.uOrigin, F.x0 - F.cx, F.y0 - F.cy);
  }

  const warm = hexToLinear(CONFIG.warmLight), cool = hexToLinear(CONFIG.coolLight), tint = hexToLinear(CONFIG.metalTint);
  gl.uniform3fv(loc.uWarm, warm);
  gl.uniform3fv(loc.uCool, cool);
  gl.uniform3fv(loc.uTint, tint);
  gl.uniform1f(loc.uB, CONFIG.bevel);
  gl.uniform1f(loc.uDisp, CONFIG.dispersion);
  gl.uniform1f(loc.uExposure, CONFIG.exposure);

  let view = { w: 1, h: 1, pxPerUnit: 1, textFrac: 0.4 };
  function layout() {
    const w = window.innerWidth, h = window.innerHeight;
    canvas.width = Math.round(w * DPR);
    canvas.height = Math.round(h * DPR);
    gl.viewport(0, 0, canvas.width, canvas.height);
    ensureFields();
    const pxW = textPixelWidth(w, h);
    view = { w: w, h: h, pxPerUnit: pxW / F.textW, textFrac: pxW / w };
    // 26° 视角的透视，只用于让反光随位置自然变化
    const visH = h / view.pxPerUnit;
    gl.uniform1f(loc.uCam, visH / (2 * Math.tan(24 * DEG)));
    gl.uniform2f(loc.uRes, canvas.width, canvas.height);
  }
  layout();
  let resizeTimer = 0;
  window.addEventListener('resize', function () {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(layout, 120);
  }, { signal: events.signal });

  /* ================= 交互 ================= */
  const pointer = { x: 0, y: 0 }, tilt = { x: 0, y: 0 };
  window.addEventListener('pointermove', function (e) {
    pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
    pointer.y = (e.clientY / window.innerHeight) * 2 - 1;
  }, { passive: true, signal: events.signal });
  canvas.addEventListener('pointerleave', function () { pointer.x = 0; pointer.y = 0; }, { signal: events.signal });

  const t0 = performance.now();
  let frame;

  /* ================= 动画循环 ================= */
  const clamp01 = function (v) { return Math.min(1, Math.max(0, v)); };
  const lerp = function (a, b, t) { return a + (b - a) * t; };
  const easeOutCubic = function (t) { return 1 - Math.pow(1 - t, 3); };
  const easeInOutSine = function (t) { return -(Math.cos(Math.PI * t) - 1) / 2; };

  function tick(now) {
    const t = (now - t0) / 1000;

    const r = easeOutCubic(clamp01((t - CONFIG.delay) / CONFIG.revealDuration));

    let p = -1, amt = 0;
    const ts = (t - CONFIG.sweepStart) / CONFIG.sweepDuration;
    if (ts >= 0 && ts < 1) { p = ts; amt = CONFIG.sweepStrength; }
    const tf = view.textFrac;
    const left = 0.5 - tf / 2, right = 0.5 + tf / 2, pad = tf * 0.25;

    // 轻微缩放 + 上移归位
    const scale = lerp(1.07, 1.0, r);
    const ppu = view.pxPerUnit * scale;
    const rw = F.w * ppu, rh = F.h * ppu;
    const cxPx = view.w / 2 + (F.x0 + F.w / 2 - F.cx) * ppu;
    const cyPx = view.h / 2 - (F.y0 + F.h / 2 - F.cy) * ppu + lerp(0.09, 0, r) * F.textH * view.pxPerUnit;
    gl.uniform4f(loc.uRect,
      (cxPx - rw / 2) / view.w * 2 - 1,
      1 - (cyPx + rh / 2) / view.h * 2,
      rw / view.w * 2,
      rh / view.h * 2);

    // 跟随鼠标 + 缓慢漂浮（通过旋转环境让反光流动）
    const k = r;
    tilt.x += (pointer.x * CONFIG.tilt - tilt.x) * 0.05;
    tilt.y += (pointer.y * CONFIG.tilt * 0.6 - tilt.y) * 0.05;
    gl.uniform2f(loc.uTilt,
      k * (tilt.x + Math.sin(t * 0.5) * 0.035),
      k * (tilt.y + Math.sin(t * 0.37) * 0.02));

    gl.uniform1f(loc.uReveal, r * 1.02);
    gl.uniform1f(loc.uSweep, p < 0 ? -10 : lerp(left - pad, right + pad, easeInOutSine(p)));
    gl.uniform1f(loc.uSweepAmt, amt);
    gl.uniform1f(loc.uBand, tf * 0.09);
    gl.uniform1f(loc.uGlowAmt, CONFIG.glow * (1 + (amt > 0 ? 0.6 * amt * Math.sin(Math.PI * clamp01(p)) : 0)));

    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    frame = requestAnimationFrame(tick);
  }
  frame = requestAnimationFrame(tick);
  return () => {
    cancelAnimationFrame(frame);
    clearTimeout(resizeTimer);
    events.abort();
    gl.deleteTexture(texSDF);
    gl.deleteTexture(texGlow);
    gl.deleteBuffer(vbo);
    gl.deleteProgram(prog);
  };
}
