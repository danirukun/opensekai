// Checks the reaction offset formula of the spec: O_b = conj(T_p) * conj(D_a) * D_b * T_p, layer value O_b * B_b.
const mul = (a, b) => [a[3]*b[0]+a[0]*b[3]+a[1]*b[2]-a[2]*b[1], a[3]*b[1]-a[0]*b[2]+a[1]*b[3]+a[2]*b[0], a[3]*b[2]+a[0]*b[1]-a[1]*b[0]+a[2]*b[3], a[3]*b[3]-a[0]*b[0]-a[1]*b[1]-a[2]*b[2]];
const conj = q => [-q[0], -q[1], -q[2], q[3]];
const rnd = () => { const q = [0,0,0,0].map(() => Math.random()*2-1), n = Math.hypot(...q); return q.map(v => v/n); };
const angle = (a, b) => { const d = mul(a, conj(b)); return 2*Math.acos(Math.min(1, Math.abs(d[3])))*180/Math.PI; };
const I = [0,0,0,1];
// bone: [name, parent, hasBody]
const BONES = [['hips',null,true],['spine','hips',true],['chest','spine',true],['upperChest','chest',false],['neck','upperChest',true],['head','neck',true],['lShoulder','upperChest',false],['lUpperArm','lShoulder',true],['lLowerArm','lUpperArm',true],['lHand','lLowerArm',true]];
let worst = 0;
for (let trial = 0; trial < 200; trial++) {
  const base = {}, blueprint = {}, local = {}, T = {}, S = {}, D = {}, anc = {};
  for (const [name, parent, body] of BONES) {
    base[name] = rnd(); blueprint[name] = Math.random() < 0.5 ? rnd() : I;
    local[name] = mul(blueprint[name], base[name]);           // pose after the Blueprint offsets: B * L0
    T[name] = parent ? mul(T[parent], local[name]) : local[name];
    anc[name] = parent ? (BONES.find(b => b[0] === parent)[2] ? parent : anc[parent]) : null;
    S[name] = !body ? null : name === 'hips' ? T[name] : rnd(); // simulated body rotation (hips kinematic)
    D[name] = body ? mul(S[name], conj(T[name])) : null;
  }
  // Layer values, then forward kinematics as the renderer does: local = offset * L0.
  const W = {};
  for (const [name, parent, body] of BONES) {
    let layer = blueprint[name];
    if (body && parent) { const O = mul(mul(mul(conj(T[parent]), conj(D[anc[name]])), D[name]), T[parent]); layer = mul(O, blueprint[name]); }
    const l = mul(layer, base[name]);
    W[name] = parent ? mul(W[parent], l) : l;
    const expected = body ? S[name] : mul(D[anc[name]], T[name]); // a bone without a body follows its ancestor body
    worst = Math.max(worst, angle(W[name], expected));
  }
}
console.log('worst error in degrees over 200 random poses:', worst.toExponential(2));
