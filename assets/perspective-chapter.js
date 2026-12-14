'use strict';

function mountPerspectiveChapter(panel, { artwork, grain, onFinish, onFirstCrossed, onHintChange, sound }) {

  const canvas = panel.querySelector('canvas');
  const ctx = canvas.getContext('2d');
  const find = name => panel.querySelector(`[data-orbit="${name}"]`);
  const walk = find('walk');
  const finish = find('finish');
  const turnButton = find('turn');
  const press = find('press');
  const chartButtons = find('chart');
  const status = find('status');
  const art = find('art');
  const artPaper = find('art-paper');
  const artCaption = find('art-caption');
  const lift = find('lift');
  const refine = find('refine');
  const viewTools = ['reset-view', 'zoom-out', 'zoom-in', 'restart', 'guide'].map(find).concat(refine);
  const steps = [...panel.querySelectorAll('.orbit-steps li')];
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const wideView = matchMedia('(min-width: 761px)');
  const fullTurn = 2 * Math.PI;
  const minPitch = .16;
  const maxPitch = 1.12;
  const tolerance = .145;
  const snapTolerance = .29;
  const firstJoinNear = .58;
  const center = [3.15, .92, 2.85];
  const initialCamera = { yaw: 2.51, pitch: .58, zoom: 1 };
  const printYaw = initialCamera.yaw - .22;
  const pivot = [3.62,1.80,4.02];
  const landings = [[1.03, 1.10, 2.87], [3.92, 1.79, 4.03], [5.23, 2.84, 1.67]];
  const joins = [
    { from: [1.75, 1.10, 3.02], to: [3.25, 1.79, 3.82], name: '走过第一段', ink: '#ffd486' },
    { from: [4.29, 1.79, 3.45], to: [4.80, 2.84, 2.12], name: '走上第二段', ink: '#ffc19b' }
  ];
  const landmarks = [
    { name: '太平桥码头', point: [.65,.64,1.18], offset: [-80,34] },
    { name: '盐马古道', point: [3.23,1.72,3.28], offset: [-65,62] },
    { name: '东溪老街', point: [5.39,3.05,1.40], offset: [18,-35] }
  ];
  const camera = { ...initialCamera };
  const faces = [];
  let reached = 0;
  let pointer;
  let crossing = null;
  let moving = false;
  let frame;
  let form = 'flat';
  let heightScale = 0;
  let artProgress = 0;
  let dragFrame = 0;
  let snapFrame = 0;
  let pendingOrbit;
  let settling = false;
  let walkedByTouch = false;
  let woodPattern;
  let lastAligned = false;
  let landingAngle = 0;
  let landingTurned = false;
  let turning = false;
  let riverPage=0, berth=5, flame=false, delivered=false, sailing=null, storedView;
  let renderMesh;
  const moorings=[2,4,5,6,7,9,12,13,14];
  const channels=[[5,6],[6,7],[7,2],[7,12],[12,13],[13,14],[14,9],[9,4]];
  const soundings={5:[116,328],6:[253,281],7:[415,267],2:[378,128],12:[459,379],13:[601,357],14:[730,316],9:[690,224],4:[729,121]};
  const paperPoint=i=>soundings[i];
  function boatOffset(i){
    return [(i%5)*.62,(Math.floor(i/5)-1)*.21];
  }
  function ferryOffset(){
    if(!sailing)return boatOffset(berth);
    return atProgress(boatOffset(berth),boatOffset(sailing.to),sailing.t);
  }

  function loadWoodPattern() {
    if (!grain.complete || !grain.naturalWidth) return;
    woodPattern = ctx.createPattern(grain,'no-repeat');
    if (!panel.hidden) draw();
  }

  const backdrop = riverArt.riverSky(canvas.width,canvas.height,'sunset');
  const valley=document.querySelector('#valley');
  const colorValley=()=>{riverArt.valleyWash(backdrop,valley);if(!panel.hidden)draw();};
  if(valley.complete)riverArt.valleyWash(backdrop,valley);else valley.addEventListener('load',colorValley,{once:true});
  const paper = document.createElement('canvas');
  paper.width = canvas.width;
  paper.height = canvas.height;
  const paperCtx = paper.getContext('2d');
  paperCtx.fillStyle = riverArt.gradient(paperCtx, 50, 20, canvas.width, canvas.height, ['#e2d3ad','#c5aa85','#9e7659']);
  paperCtx.fillRect(0,0,paper.width,paper.height);
  riverArt.grain(paperCtx,paper.width,paper.height,16000,83104);
  paperCtx.strokeStyle = '#7f594867';
  paperCtx.strokeRect(12,12,paper.width-24,paper.height-24);
  paperCtx.strokeStyle = '#fff1c744';
  paperCtx.strokeRect(15,15,paper.width-30,paper.height-30);

  function addFace(vertices, normal, color) {
    const altitude = vertices.reduce((sum, point) => sum + point[1], 0) / vertices.length;
    const light = Math.round((normal[1] * .15 - normal[0] * .10 - normal[2] * .08) * 10) / 10;
    const face = { vertices, normal, color, altitude, light };
    faces.push(face);
    return face;
  }

  function block(x1, z1, x2, z2, bottom, top, palette) {
    const [surface, front, side] = palette;
    const a = [x1, top, z1], b = [x2, top, z1], c = [x2, top, z2], d = [x1, top, z2];
    const e = [x1, bottom, z1], f = [x2, bottom, z1], g = [x2, bottom, z2], h = [x1, bottom, z2];
    const topFace = addFace([a, b, c, d], [0, 1, 0], surface);
    const sides = [addFace([d,c,g,h],[0,0,1],front), addFace([c,b,f,g],[1,0,0],side),
      addFace([b,a,e,f],[0,0,-1],side), addFace([a,d,h,e],[-1,0,0],front)];
    const stonework = palette === rock || palette === retaining || palette === archStone;
    if (stonework || palette === base || (palette === wood && top-bottom>.4)) {
      for (const face of sides) siding(face, top-bottom, stonework ? rock : palette);
    }
    return topFace;
  }

  const base = ['#62534d', '#514640', '#645449'];
  const rock = ['#9aab9e', '#708b87', '#667b79'];
  const wood = ['#bb8667', '#987059', '#886352'];
  const plinth = ['#a2c6b9', '#6e93a1', '#617d92'];
  const stone = ['#ffe8b6', '#d99f80', '#bb8891'];
  const slate = ['#648d96', '#486679', '#577785'];
  const river = ['#538e90', '#466e78', '#609493'];
  const lamp = ['#ffdd9b', '#ffd183', '#f0ac69'];
  const printColors = { '#6a617b':'#e5c89e', '#a2c6b9':'#c5a578', '#dd9c7c':'#c8a376', '#71bfb8':'#366978', '#9dbfb4':'#8f9c8d', '#ffe8b6':'#f3dcb4', '#648d96':'#375968', '#ffdd9b':'#eeb27e' };
  const retaining = ['#a2c7b6','#78a0a1','#6c8f9b'];
  const archStone = ['#f2c6a4','#ce948b','#a98391'];

  function siding(face, height, material) {
    const [a,b,c,d] = face.vertices;
    const uv = (u,v) => atProgress(atProgress(a,b,u),atProgress(d,c,u),v);
    const courses = Math.min(7,Math.max(1,Math.ceil(height/(material === rock ? .235 : .25))));
    face.detail = [];
    for (let i=1; i<courses; i++) {
      const t = i/courses;
      const jog = (i%2 ? .42 : .59);
      face.detail.push([uv(0,t),uv(1,t+.018),material === rock ? '#42697158' : '#291e2877']);
      face.detail.push([uv(.06,t+.025),uv(.92,t+.043),material === rock ? '#b6c2af4d' : '#f2b78149']);
      if (material === rock) face.detail.push([uv(jog,t),uv(jog+.02,Math.min(1,t+1/courses)),'#52727946']);
    }
  }

  function shingledRoof(x, z, width, length, top) {
    const x1=x-.13, x2=x+width+.13, midpoint=z+length*.5;
    const zSections=[z-.13,z+length*.19,midpoint,z+length*.81,z+length+.13];
    const levels=[.06,.075,.37,.075,.06];
    const section=(index,u) => [x1+(x2-x1)*u, top+levels[index]+.13*Math.abs(2*u-1)**4, zSections[index]];
    for (let i=0; i<4; i++) {
      const rise = levels[i+1]-levels[i];
      const normal = [0,1,-rise/(zSections[i+1]-zSections[i])];
      for (let bay=0;bay<10;bay++) {
        const u=bay/10,v=(bay+1)/10;
        const a=section(i,u), b=section(i,v), c=section(i+1,v), d=section(i+1,u);
        const face = addFace([a,b,c,d],normal,i===0||i===3?'#698085':'#536a70');
        face.detail = [[a,b,'#c1cabe82']];
        const rib=u+.036,raised=(j,f)=>{const p=section(j,f);p[1]+=.007;return p;};
        face.detail.push([raised(i,rib),raised(i+1,rib),'#263d49ba']);
        face.detail.push([raised(i,rib+.015),raised(i+1,rib+.015),'#bdccbf9c']);
        face.detail.push([atProgress(a,d,.49),atProgress(b,c,.49),'#333f455a']);
      }
    }
    for (const [u,normal] of [[0,[-1,0,0]],[1,[1,0,0]]]) {
      const rim = zSections.map((_,index) => section(index,u));
      addFace([...rim,[rim[0][0],top-.035,rim[4][2]],[rim[0][0],top-.035,rim[0][2]]],normal,slate[1]);
    }
  }

  function house(x, z, width, length, level, gallery=false) {
    const deck = level + .67;
    const top = deck + .65;
    for (const [cx, cz] of [[x + .08, z + .08], [x + width - .16, z + .08], [x + .08, z + length - .16], [x + width - .16, z + length - .16]]) {
      block(cx, cz, cx + .10, cz + .10, level, deck, wood);
    }
    block(x-.025, z-.04, x + width+.025, z + length+.04, deck - .08, deck, stone);
    block(x + .06, z + .05, x + width - .06, z + length - .05, deck, top, wood);
    const lx = x + width * .5, lz = z + length * .5;
    const windows = [[lx-.20,z+length-.046,lx+.20,z+length-.044,[0,0,1]],
      [x+width-.056,lz-.15,x+width-.054,lz+.15,[1,0,0]],
      [lx-.15,z+.047,lx+.15,z+.048,[0,0,-1]],
      [x+.056,lz-.13,x+.057,lz+.13,[-1,0,0]]];
    for (const [x1,z1,x2,z2,normal] of windows) {
      const a=[x1,deck+.46,z1],b=[x2,deck+.46,z2],c=[x2,deck+.20,z2],d=[x1,deck+.20,z1];
      const windowFace=addFace([a,b,c,d],normal,lamp[0]);
      windowFace.detail = [[atProgress(a,d,.50),atProgress(b,c,.50),'#805640db']];
      for (const u of [.25,.5,.75]) windowFace.detail.push([atProgress(a,b,u),atProgress(d,c,u),'#77513fdf']);
      windowFace.glow = atProgress(a,c,.5);
    }
    const q = z + length + .033;
    const front = addFace([[x,deck+.18,q],[x+width,deck+.18,q],[x+width,deck+.035,q],[x,deck+.035,q]], [0,0,1], '#694938');
    front.detail = [[[x,deck+.18,q],[x+width,deck+.18,q],'#e8b982cd']];
    for (let rail = x + .12; rail < x+width; rail += .14) front.detail.push([[rail,deck+.17,q],[rail,deck+.04,q],'#c5976b9d']);
    shingledRoof(x,z,width,length,top);
    // Braced overhang, plank balcony and raised ridge of a riverside timber house.
    const over=z+length+.18;
    block(x-.07,z+length-.03,x+width+.07,over,deck-.055,deck+.015,wood);
    for(const px of [x+.04,x+width-.08]){
      beam([px,deck-.40,z+length-.10],[px,deck-.06,over-.025],.028,'#73543e');
      beam([px,deck+.01,over-.02],[px,deck+.25,over-.02],.023,'#957257');
    }
    beam([x-.045,deck+.24,over-.02],[x+width+.045,deck+.24,over-.02],.023,'#b79065');
    for(let k=0;k<=6;k++){
      const px=x+width*k/6;
      beam([px,deck+.02,over-.02],[px,deck+.24,over-.02],.011,'#815e4e');
    }
    for(let k=0;k<8;k++){
      const u=k/8,v=(k+1)/8, y=f=>top+.39+.13*Math.abs(2*f-1)**4;
      beam([x-.14+(width+.28)*u,y(u),lz],[x-.14+(width+.28)*v,y(v),lz],.032,'#92968c');
    }
    if(gallery){
      // A second lower roof shelters the cantilevered tea gallery.
      const left=x-.31,right=x+.12,front=z-.11,back=z+length+.13;
      block(left,front,right,back,deck-.065,deck+.015,wood);
      for(const end of [front+.045,back-.045]){
        beam([left+.04,level,end],[left+.04,deck+.43,end],.032,'#805c43');
        beam([left+.05,deck-.25,end],[right,deck,end],.03,'#806049');
      }
      beam([left+.035,deck+.20,front],[left+.035,deck+.20,back],.019,'#b39265');
      const hood=addFace([[left-.09,deck+.44,front-.06],[right,deck+.59,front-.06],[right,deck+.59,back+.06],[left-.09,deck+.44,back+.06]],[-.3,1,0],'#596f72');
      hood.detail=[];
      for(let j=0;j<9;j++){
        const p=front+(back-front)*j/8;hood.detail.push([[left-.09,deck+.44,p],[right,deck+.59,p],'#b7bcaaac']);
      }
    }
  }

  function beam(a,b,r,color){
    const d=b.map((v,i)=>v-a[i]), length=Math.hypot(...d);
    const axis=d.map(v=>v/length);
    const horiz=Math.hypot(axis[0],axis[2]);
    const u=horiz>.001?[axis[2]/horiz,0,-axis[0]/horiz]:[1,0,0];
    const v=[axis[1]*u[2],axis[2]*u[0]-axis[0]*u[2],-axis[1]*u[0]];
    const rim=(p,k)=>p.map((x,i)=>x+r*(Math.cos(k)*u[i]+Math.sin(k)*v[i]));
    for(let i=0;i<6;i++){
      const l=i*Math.PI/3,h=l+Math.PI/3;
      addFace([rim(a,l),rim(b,l),rim(b,h),rim(a,h)],rim([0,0,0],(l+h)/2).map(n=>n/r),color);
    }
  }

  function hangingLight(x,y,z,r){
    beam([x,y+.22,z],[x,y+.095,z],.009,'#594a3c');
    for(let k=0;k<8;k++){
      const angle=k*Math.PI/4,next=angle+Math.PI/4;
      const point=(a,rad,h)=>[x+rad*Math.cos(a),y+h,z+rad*Math.sin(a)];
      for(const [a,b,ra,rb,tint] of [[-.10,-.065,r*.65,r,'#ad7857'],[-.065,.065,r,r,'#f0be79'],[.065,.092,r,r*.65,'#9d714e']]){
        const f=addFace([point(angle,ra,a),point(next,ra,a),point(next,rb,b),point(angle,rb,b)],[Math.cos(angle+.39),0,Math.sin(angle+.39)],tint);
        if(a===-.065){f.emissive=true;f.detail=[[point(angle,ra,a),point(angle,rb,b),'#ae795877']];}
      }
    }
    beam([x,y-.10,z],[x,y-.19,z],.012,'#985d4d');
  }

  function outcrop(x,z,rx,rz,h,seed){
    const colors=['#768985','#83948b','#83918a','#97a393'];
    const ring=(j,scale,y)=>{
      const a=(j%9)*fullTurn/9,noise=.90+.10*Math.sin((j%9)*17+seed);
      return [x+Math.cos(a)*rx*scale*noise,.34+h*y+Math.sin((j%9)*7+seed)*.025*y,z+Math.sin(a)*rz*scale*noise];
    };
    for(let j=0;j<9;j++){
      const n=[Math.cos((j+.5)*fullTurn/9),.18,Math.sin((j+.5)*fullTurn/9)];
      for(const [s1,s2,y1,y2,k] of [[1,.91,0,.25,0],[.91,.75,.25,.68,1],[.75,.55,.68,.97,2]]){
        const f=addFace([ring(j,s1,y1),ring(j+1,s1,y1),ring(j+1,s2,y2),ring(j,s2,y2)],n,colors[(j+seed+k)%4]);
        f.detail=[[ring(j,s2,y2),ring(j+1,s2,y2),'#c1c4ac68']];
      }
      addFace([ring(j,.55,.97),ring(j+1,.55,.97),[x,.34+h,z]],[0,1,0],'#a4ad92');
    }
  }

  function terrace(x, z, xx, zz, height, rotating = false) {
    const floor=.34, lintel=height-.12;
    const left=x+.08, right=xx-.08, centerX=(left+right)/2;
    const radius=(right-left)*.31, front=zz-.09, back=z+.09;
    const spring=floor+(lintel-floor)*.46, rise=(lintel-spring)*.8;
    block(left,back,centerX-radius,front,floor,lintel,rock);
    block(centerX+radius,back,right,front,floor,lintel,rock);
    const curve=(t,depth)=>[centerX+radius*Math.cos(t),spring+rise*Math.sin(t),depth];
    for (let i=0;i<10;i++) {
      const t=i*Math.PI/10, u=(i+1)*Math.PI/10;
      for (const [depth,dir] of [[front,1],[back,-1]]) {
        const a=curve(t,depth), b=curve(u,depth);
        addFace([a,b,[b[0],lintel,depth],[a[0],lintel,depth]],[0,0,dir],dir>0?rock[1]:rock[2]);
      }
      const mid=(t+u)/2;
      addFace([curve(t,front),curve(u,front),curve(u,back),curve(t,back)],[-Math.cos(mid),-Math.sin(mid),0],'#718298');
    }
    const first = faces.length;
    const face = block(x, z, xx, zz, height - .12, height, stone);
    if (rotating) for (const piece of faces.slice(first)) piece.rotating = true;
    face.detail = [];
    for (let i = x + .12; i < xx - .04; i += .28) {
      const notch = (i*3)%1;
      face.detail.push([[i,height,z+.035],[i+.026,height,zz-.04],'#674d44a4']);
      face.detail.push([[i+.023,height,z+.045],[i+.056,height,zz-.06],'#ffdeb08c']);
      face.detail.push([[i,height,z+.06+notch*(zz-z-.13)],[Math.min(i+.19,xx),height,z+.06+notch*(zz-z-.13)],'#694d4b7c']);
    }
  }

  function tree(x, z, floor, height, old = false) {
    const bark = ['#846c50','#504539','#3a3937'];
    const trunk = old ? .085 : .027;
    block(x-trunk,z-trunk,x+trunk,z+trunk,floor,floor+height*.71,bark);
    if (old) {
      for (const [dx,dz,base] of [[-.25,.21,floor-.06],[.34,.04,floor-.10],[-.06,-.27,floor+.01],[.23,.19,floor-.04]]) {
        addFace([[x-.055,floor+.31,z-.03],[x+.065,floor+.16,z+.052],[x+dx,base,z+dz]], [dx,.8,dz], '#786449');
        addFace([[x+.065,floor+.16,z+.052],[x+dx,base,z+dz],[x+dx*.79,base-.043,z+dz]], [dx,.4,dz], '#50493c');
      }
    }
    const leaves = old ? ['#d0b887','#b4a882','#c7b78a','#a29d88','#ddc697','#b0a286']
      : ['#94c7ae','#72a49e','#80b8a5','#75a69e','#a8cfad','#64989a'];
    for (const [dx,dz,r,dy] of [[-.17,.07,.23,.72],[.14,.07,.20,.80],[-.025,-.15,.18,.91],[.015,.007,.25,1]]) {
      const radius = r * (old ? 2.06 : 1);
      const cx=x+dx*(old ? 1.6 : 1), cz=z+dz*(old ? 1.4 : 1), cy=floor+height*dy;
      const crown=[cx+.02,cy+radius*.56,cz-.045];
      const skirt = [], shoulder=[];
      for (let side=0;side<7;side++) {
        const angle = side*fullTurn/7;
        const dx = Math.cos(angle), dz = Math.sin(angle);
        const irregular = .8+(side*17%9)/22;
        skirt.push([cx+dx*radius*irregular,cy-radius*(.20+side%3*.09),cz+dz*radius*irregular]);
        shoulder.push([cx+dx*radius*.77,cy+radius*(.27+side%4*.05),cz+dz*radius*.76]);
      }
      for (let side=0;side<7;side++) {
        const next=(side+1)%7, normal=side*fullTurn/7+Math.PI/7;
        addFace([crown,shoulder[side],shoulder[next]],[Math.cos(normal)*.4,1,Math.sin(normal)*.4],leaves[side%6]);
        addFace([shoulder[side],skirt[side],skirt[next],shoulder[next]],[Math.cos(normal),.20,Math.sin(normal)],leaves[(side+2)%6]);
      }
    }
  }

  function stairsAlongBank(x, z, width, length, low, high, count) {
    for (let step = 0; step < count; step++) {
      const at = z + step * length / count;
      const top = low + (high-low)*step/(count-1);
      const uneven = (step%3-1)*.018;
      const face = block(x+uneven,at,x+width,at+length/count+.018,.34,top,stone);
      face.detail = [[[x+.035,top,at+.012],[x+width-.045,top,at+.019],'#ffe5b49d']];
    }
  }

  function bridgeAndWharf() {
    const cx=.97, spring=.389, innerRadius=.40, outerRadius=.54;
    const front = 1.84, back = 1.49;
    const opening = (t,r,z) => [cx+Math.cos(t)*r,spring+Math.sin(t)*r*.84,z];
    for (let step = 0; step < 9; step++) {
      const a = Math.PI*step/9, b = Math.PI*(step+1)/9;
      const rim = step%2 ? '#97a698' : '#aeb397';
      for (const [z,dir] of [[front,1],[back,-1]]) {
        addFace([opening(a,innerRadius,z),opening(b,innerRadius,z),opening(b,outerRadius,z),opening(a,outerRadius,z)],[0,0,dir],rim);
        const [ax,ay] = opening(a,outerRadius,z), [bx,by] = opening(b,outerRadius,z);
        addFace([[ax,ay,z],[bx,by,z],[bx,.86,z],[ax,.86,z]],[0,0,dir],'#75847a');
      }
      addFace([opening(a,innerRadius,back),opening(a,innerRadius,front),opening(b,innerRadius,front),opening(b,innerRadius,back)],[-Math.cos((a+b)/2),-.62,0],'#34494e');
    }
    block(.20,back,.45,front,.34,.86,archStone);
    block(1.49,back,1.76,front,.34,.86,archStone);
    block(.19,back-.018,1.77,front+.022,.86,.913,stone);
    for (const z of [front-.015,back-.012]) block(.28,z,1.70,z+.039,.913,.965,archStone);

    block(.35,.68,1.14,1.04,.34,.46,archStone);
    block(.47,.83,1.17,1.20,.39,.55,archStone);
    stairsAlongBank(1.50,1.06,.42,.47,.48,.87,5);
    stairsAlongBank(.49,1.85,.58,.53,.91,1.10,5);
    const sacks = ['#c7b58a','#927758','#71614b'];
    for (const [x,z] of [[.49,.96],[.62,1.04],[.49,1.09]]) block(x,z,x+.085,z+.086,.55,.648,sacks);
  }

  block(.14, .12, 6.17, 5.48, -.26, .08, base);
  block(.105, .09, 6.20, 5.51, .08, .131, stone);
  block(.18, .15, 6.13, 5.43, .131, .219, base);
  const frameFace = block(.26, .24, 6.05, 5.33, .219, .34, plinth);
  frameFace.detail = [];
  for (let z=.49; z<5.31; z+=.23) {
    const x = .27+Math.abs(Math.sin(z*9))*.23;
    frameFace.detail.push([[x,.34,z],[5.97,.34,z+Math.sin(z*18)*.065],'#e6b7832c']);
  }
  const riverFace = block(.34, .28, 5.98, 1.04, .33, .37, river);
  riverFace.water=true;
  riverFace.detail = [];
  for (let i=0; i<30; i++) {
    const x = .38+((i*73)%137)/137*5.1;
    const z = .32 + ((i*19)%71)/104;
    riverFace.detail.push([[x,.37,z],[x+.29+(i%4)*.07,.37,z+.009],i%3 ? '#9fd8c58c' : '#edc591b0']);
  }
  block(.34, 1.03, 1.55, 2.18, .33, .37, river);
  // The little covered ferry gives the eye a human scale below the high street.
  const ferryStart=faces.length;
  const hull=[[2.54,.53,.69],[2.78,.51,.55],[3.27,.51,.55],[3.52,.55,.69],[3.27,.51,.83],[2.78,.51,.83]];
  addFace(hull,[0,1,0],'#b87566');
  for (let i=0;i<hull.length;i++) {
    const a=hull[i], b=hull[(i+1)%hull.length];
    const keel=([x,,z])=>[3.03+(x-3.03)*.83,.383,.69+(z-.69)*.46];
    addFace([a,b,keel(b),keel(a)],[b[2]-a[2],0,a[0]-b[0]],'#835d68');
  }
  for (const x of [2.82,3.17]) block(x,.65,x+.035,.73,.51,.70,wood);
  for (let i=0;i<6;i++) {
    const arc=(x,k)=>[x,.64+.14*Math.sin(k*Math.PI/6),.69+.14*Math.cos(k*Math.PI/6)];
    const mid=(i+.5)*Math.PI/6;
    addFace([arc(2.78,i),arc(3.25,i),arc(3.25,i+1),arc(2.78,i+1)],[0,Math.sin(mid),Math.cos(mid)],'#ebc28d');
  }
  beam([3.18,.59,.85],[3.47,.40,.96],.014,'#976c4f');
  for(const face of faces.slice(ferryStart))face.ferry=true;
  bridgeAndWharf();
  for(const gx of [3.93,4.75]){
    for(const gz of [.35,1.02]){
      block(gx-.055,gz-.055,gx+.055,gz+.055,.36,.91,retaining);
      block(gx-.08,gz-.08,gx+.08,gz+.08,.88,.95,stone);
    }
    beam([gx,.98,.31],[gx,.98,1.08],.038,'#856749');
    const gateStart=faces.length;
    for(let k=0;k<3;k++)block(gx-.028,.40,gx+.028,.99,.39+k*.059,.44+k*.059,wood);
    for(const face of faces.slice(gateStart))face.lock=gx<4?1:2;
  }
  for (const [x,z,h] of [[.49,2.14,.47],[.86,2.16,.54],[1.23,2.19,.48],[1.54,1.78,.50],[1.66,1.20,.52],[2.14,1.04,.48],[3.47,1.04,.41],[5.73,.88,.46]]) {
    block(x,z,x+.24,z+.18,.34,h,rock);
  }
  terrace(.45, 2.30, 1.75, 3.27, 1.10);
  terrace(3.25, 3.45, 4.55, 4.45, 1.79, true);
  for(let k=0;k<24;k++){
    const a=k*fullTurn/24,b=(k+1)*fullTurn/24,r=.48;
    const hub=(angle,rad,h)=>[pivot[0]+rad*Math.cos(angle),h,pivot[2]+rad*Math.sin(angle)];
    const face=addFace([hub(a,r,1.66),hub(b,r,1.66),hub(b,r,1.52),hub(a,r,1.52)],[Math.cos(a),0,Math.sin(a)],k%3?'#497673':'#b29d70');
    face.rotating=true;
  }
  terrace(4.55, 1.20, 5.65, 2.12, 2.84);
  block(1.56,1.39,4.57,2.85,.34,.74,retaining);
  block(2.53,1.44,4.56,2.66,.74,1.15,retaining);
  block(3.30,1.50,4.54,2.34,1.15,1.55,retaining);
  block(4.10,1.49,4.53,2.22,1.55,1.98,retaining);
  block(2.70,3.86,5.64,4.85,.34,.68,retaining);
  stairsAlongBank(3.34,2.78,.60,.71,.84,1.78,7);
  block(.49, 3.94, 1.72, 5.01, .34, .82, rock);
  block(2.22, 4.62, 3.27, 5.08, .34, 1.04, rock);
  block(2.15, 1.22, 3.24, 2.30, .34, 1.46, rock);
  block(5.01, 3.68, 5.94, 4.53, .34, 1.12, rock);
  block(5.56, 1.26, 6.14, 2.03, .34, 2.32, rock);
  house(.62, 4.01, .94, .77, .82,true);
  // Print sheets drying under the eaves of the open riverside workshop.
  for (const x of [2.35,3.03]) block(x,4.76,x+.05,4.82,1.04,1.96,wood);
  shingledRoof(2.28,4.54,.85,.44,1.96);
  for (let i=0;i<3;i++) {
    const x=2.38+i*.21, y=1.88-i%2*.04;
    const sheet=[[x,y,4.80],[x+.17,y,4.80],[x+.18,y-.49,4.88],[x+.02,y-.45,4.87]];
    for (const dir of [-1,1]) {
      const face=addFace(sheet,[0,0,dir],i===1?'#d57d70':'#edc797');
      face.detail=[[atProgress(sheet[0],sheet[3],.76),atProgress(sheet[1],sheet[2],.76),'#965f68aa']];
    }
  }
  house(2.29, 1.37, .88, .77, 1.46,true);
  house(5.17, 3.74, .62, .63, 1.12);
  house(5.49, 1.32, .62, .82, 2.31,true);
  hangingLight(.65,1.80,3.91,.079);
  hangingLight(2.33,2.46,1.28,.082);
  hangingLight(5.46,3.31,1.21,.080);
  for(const [x,z,rx,rz,h,seed] of [[5.85,2.32,.39,.54,1.58,3],[5.80,2.72,.36,.44,.92,2],[5.91,3.13,.26,.43,.58,1],[4.77,4.87,.63,.30,.62,1],[4.1,4.90,.46,.28,.43,4],[1.73,1.27,.33,.24,.32,3],[.59,3.60,.32,.40,.40,6]])outcrop(x,z,rx,rz,h,seed);
  block(4.00,.94,4.45,1.38,.34,.54,archStone);
  tree(4.18,1.12,.54,1.07,true);
  tree(3.81,1.47,1.41,.76);
  tree(5.61, 4.75, .34, .92);
  tree(1.83, 4.12, .34, .77);
  tree(5.81,2.33,1.91,.60);
  tree(4.86,4.91,.92,.53);
  tree(.53,3.62,.67,.48);
  // Cut strata along the exposed river bank, buttressed by the banyan's roots.
  for(let k=0;k<15;k++){
    const x=1.66+k*.227,z=1.086+.032*Math.sin(k*1.76),y=.54+.076*Math.sin(k*.74);
    const a=[x,.38,z],b=[x+.233,.38,z+.016],c=[x+.217,y,z+.063],d=[x+.018,y+.028,z+.045];
    const slab=addFace([a,b,c,d],[0,.17,-1],['#928b78','#829183','#a09680'][k%3]);
    slab.detail=[[atProgress(a,d,.35),atProgress(b,c,.41),'#515c595f']];
    addFace([d,c,[x+.24,y+.045,1.29],[x,y+.049,1.31]],[0,1,0],'#a5ad99');
  }
  loadWoodPattern();
  grain.addEventListener('load',loadWoodPattern);

  function wrap(angle) {
    return ((angle + Math.PI) % fullTurn + fullTurn) % fullTurn - Math.PI;
  }

  function axes() {
    return [Math.cos(camera.yaw), Math.sin(camera.yaw), Math.cos(camera.pitch), Math.sin(camera.pitch)];
  }

  function project([x, y, z], [cy, sy, cp, sp]) {
    const dx = x - center[0], dy = (y - center[1]) * heightScale, dz = z - center[2];
    const depth = dx * sy + dz * cy;
    return [dx * cy - dz * sy, depth * sp - dy * cp, depth * cp + dy * sp];
  }

  function screen(point, basis) {
    const [x, y, z] = project(point, basis);
    const scale = 85 * camera.zoom;
    return [canvas.width * .5 + x * scale, canvas.height * .505 + y * scale, z];
  }

  function gap(join) {
    const basis = axes();
    const a = project(join.from, basis), b = project(join.to, basis);
    return Math.hypot(a[0] - b[0], a[1] - b[1]);
  }

  function alignedAngles(join) {
    const [dx, dy, dz] = join.to.map((value, index) => value - join.from[index]);
    return { yaw: Math.atan2(dx, dz), pitch: Math.atan2(dy, Math.hypot(dx, dz)) };
  }

  function trace(a, b, basis, color, width = 1.5) {
    const [x,y] = screen(a, basis), [xx,yy] = screen(b, basis);
    ctx.beginPath();
    ctx.moveTo(x,y);
    ctx.lineTo(xx,yy);
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
  }

  function atProgress(a, b, t) {
    return a.map((x, index) => x + (b[index] - x) * t);
  }

  function rotateLanding([x,y,z]) {
    const dx=x-pivot[0], dz=z-pivot[2];
    const cos=Math.cos(landingAngle), sin=Math.sin(landingAngle);
    return [pivot[0]+dx*cos-dz*sin,y,pivot[2]+dx*sin+dz*cos];
  }

  function landing(index) {
    return index===1 ? rotateLanding(landings[index]) : landings[index];
  }

  function activeJoin() {
    if (reached!==1) return joins[reached];
    if (!landingTurned || turning || !delivered) return null;
    return { ...joins[1], from: rotateLanding(joins[1].from) };
  }

  function actorPoint() {
    if (!crossing) return landing(reached);
    const { index, progress, join } = crossing;
    return progress < .5 ? atProgress(landing(index),join.from,progress*2)
      : atProgress(join.to,landing(index+1),progress*2-1);
  }

  function drawActor(point, basis) {
    const [x, y] = screen(point, basis);
    const emerge=Math.min(1,Math.max(0,(heightScale-.055)/.27));
    if(emerge<1){ctx.save();ctx.globalAlpha=1-emerge;riverArt.mark(ctx,x,y,8,'#8b4544',false);ctx.restore();}
    if(!emerge)return;
    const bob = crossing ? Math.abs(Math.sin(crossing.progress*4*Math.PI))*3 : 0;
    ctx.save();ctx.globalAlpha=emerge;riverArt.child(ctx,x,y-bob,.77);ctx.restore();
  }

  function drawJoin(join, basis, distance, isReady) {
    const a = screen(join.from, basis), b = screen(join.to, basis);
    const first = reached === 0;
    const near = Math.max(0, 1 - distance / firstJoinNear);
    const start=screen(landing(reached),basis), end=screen(landing(reached+1),basis);
    const path=isReady ? [start,a,b,end] : [a,b];
    riverArt.seam(ctx,path,near,join.ink,isReady);
    if (isReady) {
      // Two separate flights share a projected landing. Treads appear under the umbrella as it crosses.
      ctx.save();
      for (const [flight,[first,last]] of [[start,a],[b,end]].entries()) {
        const dx=last[0]-first[0], dy=last[1]-first[1], length=Math.hypot(dx,dy);
        if (length<2) continue;
        const nx=-dy/length, ny=dx/length;
        if (first) {
          ctx.strokeStyle = '#fff0b2';
          ctx.lineWidth = 1.9;
          for (const side of [-4.8, 4.8]) {
            ctx.beginPath();
            ctx.moveTo(first[0]+nx*side, first[1]+ny*side);
            ctx.lineTo(last[0]+nx*side, last[1]+ny*side);
            ctx.stroke();
          }
        }
        for (let i=1;i<=5;i++) {
          const t=i/6, lit=crossing && crossing.progress*2>=flight+t;
          const x=first[0]+t*dx,y=first[1]+t*dy;
          ctx.beginPath();ctx.moveTo(x-nx*5,y-ny*5);ctx.lineTo(x+nx*5,y+ny*5);
          ctx.strokeStyle=lit?'#fffbd1':first?'#e8b575':'#885a5c';
          ctx.lineWidth=lit?2.6:1.4;ctx.stroke();
        }
      }
      ctx.restore();
    }
    const meeting=[(a[0]+b[0])/2,(a[1]+b[1])/2];
    if (isReady) riverArt.glow(ctx,...meeting,31,'#fff0aab8','#ffcf7640');
    for (const [half,point] of [a,b].entries()) {
      const [x,y]=isReady ? meeting : point;
      const angle=half===0 ? Math.PI*.5 : -Math.PI*.5;
      const radius=wideView.matches ? 10.5 : 13.5;
      if (first && !isReady && near>0) {
        ctx.save();
        ctx.globalAlpha = near*.68;
        riverArt.glow(ctx,x,y,radius+13,'#f8d69ba8','#edab4334');
        ctx.restore();
      }
      ctx.save();
      ctx.translate(x,y);
      ctx.beginPath();
      ctx.moveTo(0,0);
      for (let k=0;k<=4;k++) {
        const t=angle+k*Math.PI/4;
        ctx.lineTo(Math.cos(t)*radius,Math.sin(t)*radius);
      }
      ctx.closePath();
      ctx.fillStyle=isReady?'#ad5049':'#704b54';
      ctx.strokeStyle='#ffe7a9'; ctx.lineWidth=2.1;
      ctx.fill();ctx.stroke();
      ctx.strokeStyle='#f7c78e';ctx.lineWidth=.9;
      ctx.beginPath();
      for(let k=1;k<=3;k++) {
        const t=angle+k*Math.PI/4;
        ctx.moveTo(0,0);ctx.lineTo(Math.cos(t)*radius*.88,Math.sin(t)*radius*.88);
      }
      ctx.stroke();ctx.restore();
    }
  }

  function drawHandle(basis) {
    if (reached!==1 || moving) return;
    const [x,y] = screen(pivot,basis);
    riverArt.mark(ctx,x,y,13,'#9be6d3',turning,true);
    ctx.save();
    ctx.strokeStyle='#d9fff0';
    ctx.lineWidth=1.7;
    ctx.beginPath();
    ctx.arc(x,y,8,Math.PI*.52,Math.PI*1.90);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x+4,y-5);
    ctx.lineTo(x+8,y-2);
    ctx.lineTo(x+10,y-7);
    ctx.stroke();
    ctx.restore();
  }

  function drawLandmarks(basis, join) {
    if (!wideView.matches || pointer?.dragging || moving) return;
    const marks = join ? [screen(join.from,basis),screen(join.to,basis)] : [];
    if (reached===1) marks.push(screen(pivot,basis));
    ctx.save();
    ctx.font = '700 16px "Songti SC", SimSun, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const { name,point,offset } = reached===1&&!delivered
      ?{name:landingTurned?'东闸通水':'西闸通水',point:[landingTurned?4.75:3.93,.9,.68],offset:[25,42]}:landmarks[reached];
    const [x,y] = screen(point,basis);
    const width = ctx.measureText(name).width + 22;
    const xx = Math.max(width/2+10, Math.min(canvas.width-width/2-10,x+offset[0]));
    const yy = Math.max(24,Math.min(canvas.height-25,y+offset[1]));
    if (marks.some(([mx,my]) => Math.abs(mx-xx)<width/2+18 && Math.abs(my-yy)<24)) {
      ctx.restore();
      return;
    }
    ctx.beginPath();
    ctx.moveTo(x,y);
    ctx.lineTo(xx,yy);
    ctx.strokeStyle='#f2d5a395';
    ctx.lineWidth=1;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x,y,2.8,0,fullTurn);
    ctx.fillStyle='#fff0b8';
    ctx.fill();
    ctx.beginPath();
    ctx.roundRect(xx-width/2,yy-12,width,24,4);
    ctx.fillStyle='#142c39ea';
    ctx.fill();
    ctx.strokeStyle='#c7b18b88';
    ctx.stroke();
    ctx.fillStyle='#ffebc3';
    ctx.fillText(name,xx,yy+.3);
    ctx.restore();
  }

  function draw() {
    if(riverPage===1 && form==='chart'){drawTide(1,axes());return;}
    ctx.drawImage(backdrop, 0, 0);
    if (heightScale < 1) {
      ctx.globalAlpha = 1 - heightScale;
      ctx.drawImage(paper,0,0);
      ctx.globalAlpha = 1;
    }
    riverArt.shadow(ctx,canvas.width*.50,canvas.height*.76,canvas.width*.42,canvas.height*.22,'#50587849');
    const basis = axes();
    const offset=ferryOffset();
    const meshDrawn=renderMesh?.(ctx,basis,heightScale,camera.zoom,landingAngle,offset,performance.now()*.0008);
    if(!meshDrawn){
    const [cy, sy, cp, sp] = basis;
    const front = [sy * cp, sp, cy * cp];
    const visible = [];
    for (const face of faces) {
      const turned = face.rotating && landingAngle !== 0;
      const normal = turned ? rotateLanding([pivot[0]+face.normal[0],face.normal[1],pivot[2]+face.normal[2]]) : face.normal;
      if (turned) { normal[0]-=pivot[0]; normal[2]-=pivot[2]; }
      if (normal.reduce((dot, component, index) => dot + component * front[index], 0) <= .001) continue;
      const points = face.vertices.map(point => {
        if(face.ferry)return screen([point[0]+offset[0],point[1],point[2]+offset[1]],basis);
        if(face.lock)return screen([point[0],point[1]+.33*(face.lock===1?1-landingAngle/(Math.PI/2):landingAngle/(Math.PI/2)),point[2]],basis);
        return screen(turned ? rotateLanding(point) : point,basis);
      });
      const distance = points.reduce((sum, point) => sum + point[2], 0) / points.length;
      visible.push({ face, points, distance, turned });
    }
    visible.sort((a,b) => {
      if (heightScale < .012) return a.face.altitude-b.face.altitude;
      const foreground = Number(a.face.altitude > .37) - Number(b.face.altitude > .37);
      return foreground || (a.face.altitude <= .37 ? a.face.altitude-b.face.altitude : a.distance-b.distance);
    });
    for (const { face, points, turned } of visible) {
      const flatInk = printColors[face.color];
      if (heightScale > 0 || !flatInk) riverArt.facet(ctx,points,face.color,face.light);
      if (heightScale < 1 && flatInk) {
        ctx.globalAlpha = 1-heightScale;
        riverArt.facet(ctx,points,flatInk,.05,'#62473579');
        ctx.globalAlpha = 1;
      }
      if (form==='lifting' && face.color===stone[0]) {
        const glint=Math.max(0,1-Math.abs(heightScale*3.8-face.altitude)/.48);
        if (glint>0) {
          riverArt.path(ctx,points);
          ctx.fillStyle='rgba(255,240,190,'+(.52*glint)+')';
          ctx.fill();
        }
      }
      if (face === frameFace && woodPattern) {
        const [a,b,,d] = points;
        const w=grain.naturalWidth, h=grain.naturalHeight;
        woodPattern.setTransform(new DOMMatrix([(b[0]-a[0])/w,(b[1]-a[1])/w,(d[0]-a[0])/h,(d[1]-a[1])/h,a[0],a[1]]));
        ctx.globalAlpha = .10;
        ctx.fillStyle = woodPattern;
        ctx.fill();
        ctx.globalAlpha = 1;
      }
      if (face.detail) for (const [a,b,color] of face.detail) trace(turned ? rotateLanding(a) : a,turned ? rotateLanding(b) : b,basis,color,.85);
      if (face.glow && heightScale > .82) {
        const [x,y] = screen(face.glow,basis);
        riverArt.glow(ctx,x,y,29,'#ffd89655','#ffbe7030');
      }
    }

    }
    if(flame && riverPage<1){
      const light=delivered?joins[1].to:[3.35+offset[0],.65,.69+offset[1]];
      const [x,y]=screen(light,basis);
      riverArt.glow(ctx,x,y-6,26,'#ffd387e8','#eab36e43');
      riverArt.ferryLamp(ctx,x,y-5,.52,true,1);
    }
    const join = activeJoin();
    if (form === 'relief') {
      drawLandmarks(basis,join);
      if (join) {
        const distance = gap(join);
        drawJoin(join,basis,distance,distance<=tolerance && (reached!==0 || !pointer?.dragging));
      }
      drawHandle(basis);
    }
    const figure = actorPoint();
    drawActor(figure, basis);
    if(riverPage>0)drawTide(riverPage,basis);
  }

  function connected(a,b){
    return channels.some(([u,v])=>(u===a&&v===b)||(u===b&&v===a));
  }
  function shutter(a,b){
    const pair=[a,b].sort((l,r)=>l-r).join('-');
    return (pair==='6-7' && landingTurned)||(pair==='12-13' && !landingTurned);
  }
  const chartPaper=document.createElement('canvas');
  chartPaper.width=860;chartPaper.height=560;
  const chartInk=chartPaper.getContext('2d');
  chartInk.fillStyle=riverArt.gradient(chartInk,0,0,820,560,['#e6d9b9','#f3e7ca','#d9c5a0']);chartInk.fillRect(0,0,860,560);
  chartInk.globalAlpha=.42;riverArt.grain(chartInk,860,560,10000,1946);chartInk.globalAlpha=1;
  for(let k=0;k<32;k++){
    chartInk.beginPath();
    for(let x=-10;x<880;x+=5){
      const y=(k<16?67+k*5:432+(k-16)*5)+18*Math.sin(x*.009+k*.10)+8*Math.sin(x*.019);
      if(x===-10)chartInk.moveTo(x,y);else chartInk.lineTo(x,y);
    }
    chartInk.strokeStyle='#68817624';chartInk.lineWidth=.8;chartInk.stroke();
  }
  function etchedHouse(x,y,s){
    chartInk.save();chartInk.translate(x,y);chartInk.scale(s,s);chartInk.lineWidth=1;
    chartInk.strokeStyle='#52695b9c';chartInk.fillStyle='#a79f7c70';
    const trace=points=>{chartInk.beginPath();points.forEach(([a,b],i)=>i?chartInk.lineTo(a,b):chartInk.moveTo(a,b));chartInk.stroke();};
    const roof=[[-28,-19],[-11,-31],[10,-30],[27,-14],[16,-16],[-15,-16],[-28,-19]];
    riverArt.path(chartInk,roof);chartInk.fill();chartInk.stroke();
    for(let k=0;k<6;k++)trace([[-11+k*4,-29],[-21+k*6,-18]]);
    trace([[-19,-16],[-19,2],[18,5],[18,-15]]);trace([[-24,1],[20,5],[24,3]]);
    for(const k of [-17,-8,7,16])trace([[k,3],[k,18+(k%4)]]);
    for(const k of [-12,-4,6])trace([[k,-12],[k+4,-12],[k+4,-4],[k,-4],[k,-12]]);
    chartInk.restore();
  }
  for(const [x,y,s] of [[85,242,.63],[105,246,.78],[131,246,.61],[326,140,.55],[344,147,.62],[757,149,.57],[780,155,.74],[808,160,.64],[530,454,.60],[558,456,.72]])etchedHouse(x,y,s);
  chartInk.strokeStyle='#9d805e77';chartInk.lineWidth=1;chartInk.strokeRect(12,12,836,536);
  function bend(id,to,from,end,f,amount){
    const dx=end[0]-from[0],dy=end[1]-from[1],l=Math.hypot(dx,dy)||1;
    const bulge=(id<to?1:-1)*(12+((id+to)*13)%20)*Math.sin(Math.PI*f)*amount;
    return [from[0]+dx*f-dy/l*bulge,from[1]+dy*f+dx/l*bulge];
  }
  function drawTide(amount,basis){
    ctx.save();ctx.globalAlpha=amount;ctx.drawImage(chartPaper,0,0);
    const spot=i=>{
      const off=boatOffset(i),[x,y]=screen([3.03+off[0],.46,.69+off[1]],basis);
      const [tx,ty]=paperPoint(i);
      return [x+(tx-x)*amount,y+(ty-y)*amount];
    };
    ctx.lineCap='round';ctx.lineJoin='round';
    for(const [color,w] of [['#a4a486',63],['#eee3c6',60],['#8c987d',55],['#ddd5ae',52],['#426f72',47],['#5e8e8a',43]]){
      ctx.strokeStyle=color;ctx.lineWidth=w*amount+.1;
      ctx.beginPath();
      for(const [a,b] of channels){
        const from=spot(a),to=spot(b);
        ctx.moveTo(...from);for(let k=1;k<=14;k++)ctx.lineTo(...bend(a,b,from,to,k/14,amount));
      }
      ctx.stroke();
    }
    for(const [a,b] of channels){
      const u=spot(a),v=spot(b);
      for(let k=1;k<22;k++){
        const [x,y]=bend(a,b,u,v,k/22,amount),spread=Math.sin(k*17.1+a)*14*amount;
        const dx=v[0]-u[0],dy=v[1]-u[1],l=Math.hypot(dx,dy)||1;
        ctx.save();ctx.translate(x-spread*dy/l,y+spread*dx/l);ctx.rotate(Math.atan2(dy,dx));
        ctx.strokeStyle=k%3?'#a6c4b182':'#446d702e';ctx.lineWidth=k%3?1:2;ctx.beginPath();ctx.moveTo(-5,0);ctx.quadraticCurveTo(0,-1.8,7,0);ctx.stroke();ctx.restore();
      }
    }
    ctx.font='600 19px "Microsoft YaHei",sans-serif';ctx.textAlign='center';
    for(const [a,b,label] of [[6,7,'西闸'],[12,13,'东闸']]){
      const [x,y]=bend(a,b,spot(a),spot(b),.5,amount),closed=shutter(a,b);
      ctx.fillStyle='#574a3d';ctx.fillText(label,x,y-36*amount);
      ctx.strokeStyle=closed?'#984e3c':'#48635b';ctx.lineWidth=5;
      for(const side of [-1,1]){
        ctx.fillStyle='#776d56';ctx.fillRect(x-7,y+side*23*amount-3,14,6);
        ctx.beginPath();ctx.moveTo(x-5,y+side*23*amount);ctx.lineTo(x,y+side*(closed?0:15)*amount);ctx.stroke();
      }
    }
    for(const id of moorings){
      const [x,y]=spot(id),next=connected(berth,id)&&!shutter(berth,id);
      ctx.beginPath();ctx.arc(x,y,(next?12:5)*amount+.2,0,fullTurn);
      ctx.fillStyle=next?'#f5d397':'#b9cdb3';ctx.fill();ctx.lineWidth=2;ctx.strokeStyle='#476c68';ctx.stroke();
    }
    const [lampX,lampY]=spot(2),[quayX,quayY]=spot(4);
    riverArt.ferryLamp(ctx,lampX,lampY-17,.88,!flame,1);
    ctx.fillStyle='#413f34';ctx.fillText(flame?'已取灯':'取船灯',lampX,lampY-45);
    ctx.fillText(delivered?'灯已到岸':'老街灯埠',quayX,quayY-36);
    const [x,y]=sailing?bend(berth,sailing.to,spot(berth),spot(sailing.to),sailing.t,amount):spot(berth);
    ctx.translate(x,y);ctx.scale(amount,amount);ctx.beginPath();ctx.moveTo(-26,-4);
    ctx.quadraticCurveTo(-18,11,7,9);ctx.quadraticCurveTo(23,7,28,-5);ctx.quadraticCurveTo(2,2,-26,-4);
    ctx.fillStyle='#624d3c';ctx.fill();
    ctx.fillStyle='#b08d59';ctx.beginPath();ctx.moveTo(-14,-3);ctx.quadraticCurveTo(-15,-23,-2,-21);ctx.lineTo(10,-19);ctx.quadraticCurveTo(16,-16,16,-3);ctx.closePath();ctx.fill();
    ctx.strokeStyle='#78644b';ctx.lineWidth=1.5;for(const k of [-7,0,7]){ctx.beginPath();ctx.moveTo(k-3,-4);ctx.quadraticCurveTo(k-6,-15,k+1,-20);ctx.stroke();}
    if(flame)riverArt.ferryLamp(ctx,19,-8,.46,true,1);
    ctx.restore();
  }
  function sail(id){
    if(form!=='chart'||sailing||delivered||!connected(berth,id)||shutter(berth,id))return;
    const complete=()=>{
      berth=id;sailing=null;
      if(berth===2&&!flame){flame=true;sound('align');}
      if(berth===4&&flame){delivered=true;sound('stamp');}
      update();
    };
    sound('water');
    if(reducedMotion.matches){complete();return;}
    sailing={to:id,t:0};update();const start=performance.now();
    function tick(now){
      const t=Math.min(1,(now-start)/270);sailing.t=t*t*(3-2*t);
      if(t===1)complete();else{draw();frame=requestAnimationFrame(tick);}
    }
    frame=requestAnimationFrame(tick);
  }
  const berthNames={2:'北湾船灯',4:'老街灯埠',5:'老码头',6:'西闸口',7:'闸心',9:'东岸',12:'南湾',13:'东闸口',14:'回水湾'};
  for(const id of moorings){
    const btn=document.createElement('button'),[x,y]=paperPoint(id);
    btn.type='button';btn.setAttribute('aria-label','驶往'+berthNames[id]);btn.dataset.berth=id;
    btn.style.left=x/860*100+'%';btn.style.top=y/560*100+'%';
    btn.addEventListener('click',()=>sail(id));chartButtons.append(btn);
  }
  function changeImpression(){
    if(reached!==1||moving||turning||sailing||!['relief','chart'].includes(form))return;
    cancelSettle();clearDragFrame();pointer=undefined;
    const pressing=form==='relief',before={...camera};
    if(pressing)storedView=before;
    const target=pressing?{yaw:0,pitch:Math.PI/2,zoom:.85}:storedView;
    const start=performance.now(),angle=wrap(target.yaw-before.yaw);
    form='printing';sound(pressing?'stamp':'turn');update();
    function paint(now){
      const t=reducedMotion.matches?1:Math.min(1,(now-start)/810),e=t*t*(3-2*t);
      riverPage=pressing?e:1-e;heightScale=1-riverPage;
      camera.yaw=before.yaw+angle*e;camera.pitch=before.pitch+(target.pitch-before.pitch)*e;
      camera.zoom=before.zoom+(target.zoom-before.zoom)*e;
      if(t===1){form=pressing?'chart':'relief';update();canvas.focus({preventScroll:true});}
      else{draw();frame=requestAnimationFrame(paint);}
    }
    paint(start);
  }

  function update(cameraOnly = false) {
    const join = activeJoin();
    const ready = form === 'relief';
    const distance = ready && join ? gap(join) : Infinity;
    const dragging = Boolean(pointer?.dragging);
    const aligned = distance<=tolerance && (reached!==0 || !dragging);
    const firstJoin = reached===0 && ready && !moving
      ? aligned ? 'ready' : distance<=tolerance ? 'overlap' : distance<firstJoinNear ? 'near' : 'search'
      : '';
    if (aligned && !lastAligned) sound(reached===0?'stone-join':'align');
    if (!dragging || reached!==0 || distance>tolerance) lastAligned = aligned;
    if (panel.dataset.firstJoin !== firstJoin) panel.dataset.firstJoin = firstJoin;
    if (panel.dataset.aligned !== String(aligned)) panel.dataset.aligned = String(aligned);
    if (canvas.dataset.dragging !== String(dragging)) canvas.dataset.dragging = String(dragging);
    const blocked = !aligned || dragging || moving || turning || (settling && reached!==0);
    if (walk.disabled !== blocked) walk.disabled = blocked;
    if (!cameraOnly) {
      panel.dataset.form = form;
      find('form-label').textContent=({flat:'平面木版',lifting:'揭山',relief:'立体山城',printing:'套印',chart:'双闸航印'})[form];
      canvas.setAttribute('aria-label',form==='chart'?'双闸航印。方向键行船，或点相邻的亮色泊位。':'山城木版。拖动或用方向键转视角，让两半伞印接合。');
      panel.dataset.route = reached < joins.length ? String(reached+1) : 'finished';
      panel.dataset.turned = String(landingTurned);
      lift.hidden = form!=='flat' && form!=='lifting';
      lift.disabled = form === 'lifting';
      for (const tool of viewTools) tool.hidden = !ready;
      find('restart').hidden=form==='flat'||form==='lifting';
      press.hidden=reached!==1||!['relief','chart','printing'].includes(form);
      press.disabled=turning||moving||!!sailing||form==='printing';
      press.textContent=form==='chart'?'揭回山城':'压印行舟';
      chartButtons.hidden=form!=='chart';
      for(const btn of chartButtons.children){
        const id=Number(btn.dataset.berth);
        btn.disabled=!!sailing||delivered||!connected(berth,id)||shutter(berth,id);
      }
      panel.dataset.berth=String(berth);
      panel.dataset.lamp=delivered?'delivered':flame?'aboard':'unlit';
      walk.hidden = !ready || !join;
      finish.hidden = !ready || reached < joins.length;
      turnButton.hidden = !ready || reached!==1;
      turnButton.disabled = moving || turning;
      turnButton.textContent = landingTurned ? '转回石台' : '转动石台';
      if (join) walk.textContent = join.name;
      const milestone=reached===0?0:reached===2?3:delivered?2:1;
      for (const [index, step] of steps.entries()) {
        step.dataset.done = String(index < milestone);
        if (index === milestone) step.setAttribute('aria-current', 'step');
        else step.removeAttribute('aria-current');
      }
    }
    const reveal = reached===2?100:delivered?(aligned?90:81):flame?65:reached===1?44:aligned?22:0;
    artProgress = Math.max(artProgress, reveal);
    if (artPaper.dataset.inkProgress !== String(artProgress)) {
      artPaper.dataset.inkProgress = String(artProgress);
      artPaper.style.setProperty('--unprinted', `${100 - artProgress}%`);
      artCaption.textContent = artProgress === 100 ? '东溪盐马古道 · 印画已展开' : artProgress ? `东溪盐马古道 · 已显影 ${artProgress}%` : '东溪盐马古道 · 待显影';
    }
    const nextMessage = form === 'flat' ? '眼前是一张平印。'
      : form === 'lifting' ? '立体木版正在展开。'
      : form==='printing'?'石阶与闸门正在套印。'
      : form==='chart'?(delivered?'外婆把灯挂上了老街。揭回山城，看看灯照到了哪里。':sailing?'船正沿着水纹前行。':('渡船在'+berthNames[berth]+'。'+(flame?'灯在船上。':'北湾有一盏船灯。')+(landingTurned?'东闸开，西闸合。':'西闸开，东闸合。')))
      : moving ? '小满正走过石阶。'
      : turning ? '石台带着小满转过山腰。'
      : reached===2 ? '小满走过两段石阶，在楼间认出了外婆留下的朱框。'
      : !join ? (landingTurned?'东闸开启，西闸落下。':'西闸开启，东闸落下。')+(delivered?'船灯已到老街。':'压下山城，外婆就能沿闸口行船。')
      : firstJoin==='ready' ? '石阶接通了。点亮起的石阶，让小满走过去。'
      : firstJoin==='overlap' ? '伞印叠上了。松手接通石阶。'
      : firstJoin==='near' ? '两个半印靠近了，再微调一点。'
      : aligned ? '两端已经对齐。伞印合圆，石阶接通了。'
      : distance < .52 ? '两枚印记很接近了。'
      : reached === 1 ? '已走过第一段石阶。' : '第一段石阶还没接通。';
    if (status.textContent !== nextMessage) status.textContent = nextMessage;
    onHintChange();
    draw();
  }

  function cross() {
    const join = activeJoin();
    if (form !== 'relief' || !join || gap(join) > tolerance || pointer?.dragging || moving || turning || (settling && reached!==0)) return;
    cancelSettle();
    Object.assign(camera, alignedAngles(join));
    sound('foot');
    if (reducedMotion.matches) { completeCrossing(); return; }
    moving = true;
    crossing = { index: reached, progress: 0, join };
    update();
    const start = performance.now();
    function advance(time) {
      crossing.progress = Math.max(0, Math.min(1, (time-start)/660));
      if (crossing.progress < 1) {
        draw();
        frame = requestAnimationFrame(advance);
        return;
      }
      completeCrossing();
    }
    frame = requestAnimationFrame(advance);
  }

  function completeCrossing() {
    moving = false;
    crossing = null;
    reached++;
    if (reached === 2) sound('finish');
    update();
    if (reached === 1) onFirstCrossed?.();
  }

  function turnLanding() {
    if (form!=='relief' || reached!==1 || moving || turning) return;
    cancelSettle();
    sound('turn');
    const from = landingAngle;
    const to = landingTurned ? 0 : Math.PI/2;
    const finishTurn = () => {
      landingAngle=to;
      landingTurned=to!==0;
      turning=false;
      update();
    };
    if (reducedMotion.matches) { finishTurn(); return; }
    turning=true;
    update();
    const start=performance.now();
    function paint(now) {
      const t=Math.min(1,(now-start)/480);
      if (t===1) { finishTurn(); return; }
      landingAngle=from+(to-from)*(t*t*(3-2*t));
      draw();
      frame=requestAnimationFrame(paint);
    }
    frame=requestAnimationFrame(paint);
  }

  function applyCamera(yaw, pitch) {
    camera.yaw = wrap(yaw);
    camera.pitch = Math.min(maxPitch, Math.max(minPitch, pitch));
  }

  function cancelSettle() {
    if (snapFrame) cancelAnimationFrame(snapFrame);
    snapFrame = 0;
    settling = false;
  }

  function setCamera(yaw, pitch) {
    cancelSettle();
    applyCamera(yaw, pitch);
    update(true);
  }

  function settleAt(join) {
    const target = alignedAngles(join);
    const before = { yaw: camera.yaw, pitch: camera.pitch };
    const yawDelta = wrap(target.yaw - before.yaw);
    const pitchDelta = target.pitch - before.pitch;
    if (reducedMotion.matches || (reached===0 && gap(join)<=tolerance) || Math.hypot(yawDelta, pitchDelta) < .015) {
      Object.assign(camera, target);
      update(true);
      return;
    }
    settling = true;
    update(true);
    const start = performance.now();
    function paint(now) {
      const t = Math.min(1, Math.max(0, (now - start) / 125));
      const eased = 1 - (1-t) ** 3;
      camera.yaw = wrap(before.yaw + yawDelta * eased);
      camera.pitch = before.pitch + pitchDelta * eased;
      if (t === 1) cancelSettle();
      update(true);
      if (t < 1) snapFrame = requestAnimationFrame(paint);
    }
    snapFrame = requestAnimationFrame(paint);
  }

  function changeZoom(change) {
    if (moving || turning) return;
    camera.zoom = Math.min(1.25, Math.max(.80, camera.zoom + change));
    update();
  }

  function resetView() {
    if (moving || turning) return;
    camera.zoom = initialCamera.zoom;
    setCamera(initialCamera.yaw, initialCamera.pitch);
  }

  function nudge(yawStep,pitchStep) {
    if (form!=='relief' || moving || turning || pointer) return false;
    const join = activeJoin();
    const wasClear = join && gap(join)>tolerance;
    setCamera(camera.yaw+yawStep,camera.pitch+pitchStep);
    if (wasClear && gap(join)<=snapTolerance) settleAt(join);
    return true;
  }

  function close() {
    cancelAnimationFrame(frame);
    cancelSettle();
    clearDragFrame();
    if (pointer && canvas.hasPointerCapture(pointer.id)) canvas.releasePointerCapture(pointer.id);
    pointer = undefined;
    crossing = null;
    moving = false;
    turning = false;
    sailing=null;
  }

  function reset() {
    close();
    reached = 0;
    berth=5;flame=false;delivered=false;riverPage=0;storedView=undefined;
    refine.open = false;
    lastAligned = false;
    landingAngle = 0;
    landingTurned = false;
    walkedByTouch = false;
    form = 'flat';
    heightScale = 0;
    artProgress = 0;
    camera.yaw = printYaw;
    camera.pitch = Math.PI / 2;
    camera.zoom = .83;
    update();
  }

  function clearDragFrame() {
    if (dragFrame) cancelAnimationFrame(dragFrame);
    dragFrame = 0;
    pendingOrbit = undefined;
  }

  function orbitFrom(event) {
    const dx = event.clientX - pointer.x, dy = event.clientY - pointer.y;
    return [pointer.yaw + dx / pointer.width * fullTurn, pointer.pitch - dy / pointer.width * 3.1];
  }

  function hitsFlight(x, y, [ax,ay], [bx,by], radius) {
    const dx=bx-ax, dy=by-ay;
    const along=Math.min(1,Math.max(0,((x-ax)*dx+(y-ay)*dy)/(dx*dx+dy*dy || 1)));
    return Math.hypot(x-ax-along*dx,y-ay-along*dy)<radius;
  }

  function raiseBoard() {
    if (form !== 'flat') return;
    sound('turn');
    const completeLift = () => {
      Object.assign(camera, initialCamera);
      heightScale = 1;
      form = 'relief';
      update();
    };
    if (reducedMotion.matches) { completeLift(); return; }
    form = 'lifting';
    update();
    const start = performance.now();
    function liftFrame(now) {
      const t = Math.min(1, Math.max(0, (now - start) / 1250));
      if (t === 1) { completeLift(); return; }
      const eased = t * t * (3 - 2 * t);
      heightScale = eased;
      camera.yaw = printYaw + (initialCamera.yaw-printYaw) * eased;
      camera.pitch = Math.PI / 2 + (initialCamera.pitch - Math.PI / 2) * eased;
      camera.zoom = .83 + .17 * eased - .095*Math.sin(Math.PI*eased);
      draw();
      frame = requestAnimationFrame(liftFrame);
    }
    frame = requestAnimationFrame(liftFrame);
  }

  canvas.addEventListener('pointerdown', event => {
    if (form !== 'relief' || pointer || moving || turning || event.button !== 0) return;
    cancelSettle();
    const width = canvas.getBoundingClientRect().width;
    pointer = { id:event.pointerId, x:event.clientX, y:event.clientY, width, yaw:camera.yaw, pitch:camera.pitch, dragging:false };
    canvas.setPointerCapture(event.pointerId);
  });

  canvas.addEventListener('pointermove', event => {
    if (!pointer || event.pointerId !== pointer.id) return;
    const sample = event.getCoalescedEvents?.().at(-1) ?? event;
    const dx = sample.clientX - pointer.x, dy = sample.clientY - pointer.y;
    if (!pointer.dragging && Math.hypot(dx,dy) < 5) return;
    pointer.dragging = true;
    pendingOrbit = orbitFrom(sample);
    if (dragFrame) return;
    dragFrame = requestAnimationFrame(() => {
      const angles = pendingOrbit;
      clearDragFrame();
      if (!angles) return;
      applyCamera(...angles);
      update(true);
    });
  });

  canvas.addEventListener('pointerup', event => {
    if (!pointer || event.pointerId !== pointer.id) return;
    const { dragging } = pointer;
    if (dragging) applyCamera(...orbitFrom(event));
    clearDragFrame();
    pointer = undefined;
    const join = activeJoin();
    if (join && dragging && gap(join) <= snapTolerance) {
      settleAt(join);
      return;
    }
    if (!dragging) {
      const bounds = canvas.getBoundingClientRect();
      const x = (event.clientX - bounds.left) * canvas.width / bounds.width;
      const y = (event.clientY - bounds.top) * canvas.height / bounds.height;
      const basis = axes();
      const [pivotX,pivotY] = screen(pivot,basis);
      if (reached===1 && Math.hypot(x-pivotX,y-pivotY)<Math.max(19,canvas.width/bounds.width*10)) {
        turnLanding();
        return;
      }
      if (join && gap(join)<=tolerance) {
        const radius = Math.max(24,canvas.width/bounds.width*17);
        const onArrival = hitsFlight(x,y,screen(join.to,basis),screen(landing(reached+1),basis),radius);
        const onDeparture = reached===0 && hitsFlight(x,y,screen(landing(0),basis),screen(join.from,basis),radius);
        if (onArrival || onDeparture) cross();
      }
    }
    update(true);
  });

  for (const kind of ['pointercancel', 'lostpointercapture']) canvas.addEventListener(kind, event => {
    if (pointer?.id !== event.pointerId) return;
    if (pendingOrbit) applyCamera(...pendingOrbit);
    clearDragFrame();
    pointer = undefined;
    update(true);
  });

  const keys = { ArrowLeft: [-.10,0], ArrowRight: [.10,0], ArrowUp: [0,.05], ArrowDown: [0,-.05] };
  canvas.addEventListener('keydown', event => {
    if (moving || turning || event.altKey || event.metaKey || event.ctrlKey) return;
    if(form==='chart'){
      const delta={ArrowLeft:-1,ArrowRight:1,ArrowUp:-5,ArrowDown:5}[event.key];
      if(delta){event.preventDefault();sail(berth+delta);}
      return;
    }
    if (form !== 'relief') {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        raiseBoard();
      }
      return;
    }
    const delta = keys[event.key];
    if (delta) {
      event.preventDefault();
      nudge(...delta);
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      if (reached===1 && !landingTurned) { turnLanding(); return; }
      const join = activeJoin();
      const distance = join ? gap(join) : Infinity;
      if (!settling && distance>tolerance && distance<=snapTolerance) settleAt(join);
      else cross();
    }
  });

  find('reset-view').addEventListener('click', resetView);
  lift.addEventListener('click', raiseBoard);
  press.addEventListener('click',changeImpression);
  find('restart').addEventListener('click', reset);
  find('zoom-in').addEventListener('click', () => changeZoom(.10));
  find('zoom-out').addEventListener('click', () => changeZoom(-.10));
  turnButton.addEventListener('pointerdown',() => { walkedByTouch=false; });
  turnButton.addEventListener('click',event => {
    if (!walkedByTouch || event.detail===0) turnLanding();
  });
  walk.addEventListener('pointerup', event => {
    if (event.pointerType === 'touch') {
      walkedByTouch = true;
      cross();
    }
  });
  walk.addEventListener('click', event => {
    if (event.pointerType !== 'touch') cross();
  });
  finish.addEventListener('pointerdown', () => { walkedByTouch = false; });
  finish.addEventListener('click', event => {
    // Reduced motion can place Next under the same tap that moved the actor.
    if (walkedByTouch && event.detail !== 0) return;
    onFinish();
  });

  return {
    open() {
      if(!panel.dataset.renderer){
        try {renderMesh=makeRiverModel(faces,canvas.width,canvas.height);}catch(error){console.warn('山城模型使用画布绘制',error);}
        panel.dataset.renderer=renderMesh?'webgl':'canvas';
      }
      if (!art.hasAttribute('src')) art.src = artwork.src;
      reset();
    },
    readHint() {
      if(form==='printing')return '木版正在套印，船的位置会保留。';
      if(reached===1&&!delivered){
        if(berth===5||berth===6)return landingTurned?'先揭回山城，把石台转回去开放西闸，再压印驶入闸心。':'压印行舟后，点相邻亮点或用方向键。先穿西闸，再从闸心向上取灯。';
        if(!flame)return '船灯在北湾，先从闸心往上驶一步取灯。';
        if(!landingTurned)return '船已在闸心一侧。揭回山城，转动石台打开东闸，再压印。';
        return '沿南湾向右过东闸，再顺东岸往上，把灯送到老街灯埠。';
      }
      if(form==='chart'&&delivered)return '灯已经送到老街，揭回山城，对齐第二段石阶。';
      if (form !== 'relief') return form === 'flat' ? '点「揭起木版」，让纸上的楼和石阶立起来。'
        : '木版正在展开。展开后就能拖动它，寻找接通石阶的角度。';
      if (moving) return '小满正在过石阶。等他走到另一头，再查看下一步。';
      if (turning) return '石台正在转动。';
      if (reached===1 && !landingTurned) return '小满到了带圆轴的石台。点青色圆轴或「转动石台」，让石台载着小满转向另一条路。';
      const join = activeJoin();
      if (!join) return '两段石阶都走通了。点「下一关」继续往渡口走。';
      if (panel.dataset.firstJoin === 'ready') return '点亮起的石阶，也可以点「走过第一段」。';
      if (panel.dataset.aligned === 'true') return `两端重合了。点「${join.name}」让小满走过去。`;
      return reached === 0 ? '两枚金色印记各是半面伞。左右拖动木版调朝向，上下拖动调高低，直到两半拼成一把伞。'
        : '两段石阶需要不同的视角。石台已经转向老街，再拖动木版，让第二对印记重合。';
    },
    nudge,
    close
  };
}

function mountReliefBoard(canvas, { readBoard, selectTile, reportAlignment, flatArtwork }) {
  const ctx = canvas.getContext('2d');
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const palette = {
    land: ['#e4cfaa', '#a68d79', .48], water: ['#ad8068', '#805d50', .99],
    gate: ['#df9a7c', '#a16f7b', .92], gap: ['#799eac', '#607d99', .30],
    rock: ['#95bfb5', '#7394a1', 1.30], print: ['#c07471', '#a06576', .89]
  };
  const startYaw = .38, startPitch = .60;
  let yaw = startYaw, pitch = startPitch, form = 1, frame, pointer, visible = false, changing = false;
  let targets = [];
  let view = null;
  let currentBridge;
  let dragFrame = 0;
  let bridgeDistance = Infinity;
  let settleFrame = 0;

  const backdrops = {
    mist: riverArt.riverSky(canvas.width,canvas.height,'mist'),
    dusk: riverArt.riverSky(canvas.width,canvas.height,'dusk')
  };
  const valley=document.querySelector('#valley');
  const colorValley=()=>{
    riverArt.valleyWash(backdrops.mist,valley);
    riverArt.valleyWash(backdrops.dusk,valley,true);
    if(visible)draw();
  };
  if(valley.complete)colorValley();else valley.addEventListener('load',colorValley,{once:true});

  function tileLines(points, kind, top) {
    const [a,b,c,d]=points;
    const uv=(u,v) => [0,1].map(i => (a[i]+(b[i]-a[i])*u)*(1-v)+(d[i]+(c[i]-d[i])*u)*v);
    function line(from,to) { ctx.moveTo(...from); ctx.lineTo(...to); }
    ctx.beginPath();
    if(kind==='land'&&top){
      for(const v of [.28,.55,.82]){
        line(uv(.07,v),uv(.93,v+.016));
        const cut=v===.55?.67:.34;line(uv(cut,v),uv(cut+.014,v-.20));
      }
      ctx.strokeStyle='#836f5782';ctx.lineWidth=.8;ctx.stroke();ctx.beginPath();
    }
    if(kind==='rock'&&!top){
      for(const v of [.26,.55,.81]){
        line(uv(.015,v),uv(.985,v+.018));
        for(const u of (v>.5?[.23,.73]:[.48]))line(uv(u,v),uv(u+.019,v-.23));
      }
      ctx.strokeStyle='#485d5d72';ctx.lineWidth=.8;ctx.stroke();ctx.beginPath();
    }
    if (kind === 'roof') {
      for (let k=1;k<8;k++) line(uv(k/8,.05),uv(k/8,.96));
      ctx.strokeStyle='#c4c9b482'; ctx.lineWidth=.8; ctx.stroke();
      return;
    }
    if (kind==='print' && top) {
      for (const inset of [.23,.32]) {
        riverArt.path(ctx,[uv(inset,inset),uv(1-inset,inset),uv(1-inset,1-inset),uv(inset,1-inset)]);
        ctx.strokeStyle='#ffe4b0'; ctx.lineWidth=1.8; ctx.stroke();
      }
      return;
    }
    const rows = top ? (kind === 'land' ? [.26,.68] : []) : [.67];
    for (const row of rows) {
      line(uv(.075,row),uv(.92,row+.035));
      if (kind === 'rock' || kind === 'land') {
        const crack = .30 + (row*3%1)*.37;
        line(uv(crack,row),uv(crack-.025,row+.12));
      }
    }
    ctx.strokeStyle = top ? '#f9e1b54f' : '#d7d5ba40';
    ctx.lineWidth = .85;
    ctx.stroke();
    ctx.beginPath();
    if (top && kind === 'land') {
      line(uv(.10,.10),uv(.89,.10));
      line(uv(.10,.90),uv(.89,.90));
    } else if (!top) line(uv(.06,.91),uv(.94,.94));
    ctx.strokeStyle = '#17243292';
    ctx.stroke();
  }

  function draw() {
    if (!visible) return;
    let { size, cells, position, options, bridge, wetView, travel, trailFlash, evening, imprint } = readBoard();
    const cy = Math.cos(yaw * form), sy = Math.sin(yaw * form);
    const inclination = Math.PI / 2 + (pitch - Math.PI / 2) * form;
    const cp = Math.cos(inclination), sp = Math.sin(inclination);
    const scale = 500/size + ((size===4?74:64)-500/size)*form - Math.sin(form*Math.PI)*3;
    const origin = size / 2;
    const project = ([x, y, z]) => {
      const dx = x - origin, dz = z - origin;
      const distance = dx * sy + dz * cy;
      return [250 + (dx * cy - dz * sy) * scale, (250 + 36 * form) + (distance * sp - y * form * cp) * scale, distance * cp + y * form * sp];
    };
    const projected = [];
    for (const [type, span] of [['stone',bridge],['water',wetView]]) {
      if (!span) continue;
      const ends = [project(span.from),project(span.to)];
      const gap = Math.hypot(ends[0][0]-ends[1][0],ends[0][1]-ends[1][1]);
      projected.push({ type, span, ends, gap });
    }
    const nearest = projected.reduce((closest,item) => !closest || item.gap<closest.gap ? item : closest,null);
    bridgeDistance = nearest?.gap ?? Infinity;
    currentBridge = nearest?.span;
    const aligned = form >= .999 && bridgeDistance <= 5.6 ? nearest.type : null;
    if (aligned !== view) {
      view = aligned;
      reportAlignment(view);
      ({ options } = readBoard());
    }
    canvas.dataset.joined = String(view === 'stone');
    canvas.dataset.view = view ?? 'none';

    ctx.drawImage(backdrops[evening ? 'dusk' : 'mist'],0,0);
    if (form < 1) {
      ctx.globalAlpha = (1 - form) * .65;
      ctx.fillStyle = '#b49370';
      ctx.fillRect(0, 0, 500, 500);
      ctx.globalAlpha = 1;
    }
    riverArt.shadow(ctx,250,350,230,125,'#4e537d48');
    const faces = [];
    const tops = [];
    const insert = (vertices, color, light, kind, top = false) => {
      const points = vertices.map(project);
      faces.push({ points,color,light,kind,top,distance:points.reduce((sum, point) => sum + point[2], 0)/points.length });
    };
    const base = (margin, top, bottom, color, lip) => {
      const rim = [[-margin,-margin],[size+margin,-margin],[size+margin,size+margin],[-margin,size+margin]];
      const vertices = (indices, y) => indices.map(i => [rim[i][0],y,rim[i][1]]);
      riverArt.facet(ctx,vertices([0,1,2,3],top).map(project),lip,.05);
      const sides = [[3,2,cy],[2,1,sy],[1,0,-cy],[0,3,-sy]];
      for (const [left,right,visibility] of sides) if (visibility*cp>.001) {
        const face = [...vertices([left,right],top),...vertices([right,left],bottom)].map(project);
        riverArt.facet(ctx,face,color,right%2 ? -.1 : 0);
      }
    };
    base(.11,-.04,-.255,imprint?.style.ink ?? '#716d87','#ad989a');
    base(.16,.115,-.04,imprint?.style.board[1] ?? '#a3888e',imprint?.style.edge ?? '#dfc5a2');
    for (const [index, tile] of cells.entries()) {
      const row = Math.floor(index / size), col = index % size;
      const from = bridge?.tiles[0] === index, to = bridge?.tiles[1] === index;
      const acrossRows = bridge?.axis === 'row';
      const x1 = from && !acrossRows ? bridge.from[0] : col + .037;
      const x2 = to && !acrossRows ? bridge.to[0] : col + .963;
      const z1 = from && acrossRows ? bridge.from[2] : row + (from || to ? .16 : .037);
      const z2 = to && acrossRows ? bridge.to[2] : row + (from || to ? .84 : .963);
      const [normalTop, normalSide, usualHeight] = palette[tile.kind];
      const layerColors = imprint && (tile.kind === 'land' ? imprint.style.stone : tile.kind === 'print' ? imprint.next.board : imprint.style.wall);
      const [topColor, sideColor] = layerColors ?? [normalTop,normalSide];
      const cliff = tile.kind==='rock';
      const besidePath = cliff && [[row-1,col],[row+1,col],[row,col-1],[row,col+1]].some(([r,c])=>
        r>=0 && r<size && c>=0 && c<size && ['land','print','gap'].includes(cells[r*size+c].kind));
      const ridge = cliff ? .14*Math.cos(row*1.52+col*.82) - (besidePath ? .45 : .04) : 0;
      const height = from ? bridge.from[1] : to ? bridge.to[1] : usualHeight+ridge;
      const bevel = cliff ? .095+(index%3)*.023 : 0;
      const a = [x1+bevel,height,z1+bevel], b = [x2-bevel,height,z1+bevel], c = [x2-bevel,height,z2-bevel], d = [x1+bevel,height,z2-bevel];
      const e = [x1,.12,z1], f = [x2,.12,z1], g = [x2,.12,z2], h = [x1,.12,z2];
      for (const [p,q,footQ,footP,facing,light] of [[d,c,g,h,cy,-.10],[b,a,e,f,-cy,0],[c,b,f,g,sy,-.10],[a,d,h,e,-sy,.05]]) {
        if (cliff) {
          const ledgeP=[footP[0],height-.18,footP[2]], ledgeQ=[footQ[0],height-.18,footQ[2]];
          if (facing*cp+sp*bevel/.18>0) insert([p,q,ledgeQ,ledgeP],topColor,light-.07);
          if (facing*cp>.001) insert([ledgeP,ledgeQ,footQ,footP],sideColor,light,tile.kind);
        } else if (facing*cp>.001) insert([p,q,footQ,footP],sideColor,light,tile.kind);
      }
      insert([a,b,c,d],tile.lamp?.lit ? '#d5a762' : topColor,.10,tile.kind,true);
      tops.push(project([(x1+x2)*.5,height,(z1+z2)*.5]));
      if (tile.kind==='print' && (tile.symbol==='A' || tile.symbol==='R')) {
        const x=col+.5, z=row+.5, sill=height+.015;
        const panelColor=imprint?.next.board[0] ?? '#b66b69';
        const sideColor=imprint?.next.board[1] ?? '#895a71';
        const capColor=imprint?.next.edge ?? '#efb29a';
        // A second, smaller frame inside the first makes the recursive entrance readable in silhouette.
        const frames=tile.symbol==='R' ? [[.32,.52,-.14],[.20,.36,.14]] : [[.30,.44,0]];
        for (const [radius,h,offset] of frames) {
          const depth=z+offset, t=.062;
          for (const [l,r,bottom,top] of [[-radius,-radius+t,sill,sill+h],[radius-t,radius,sill,sill+h],[-radius-.035,radius+.035,sill+h,sill+h+.07]]) {
            const near=depth+Math.sign(cy)*.045;
            const side=x+(sy>0?r:l);
            insert([[x+l,top,near],[x+r,top,near],[x+r,bottom,near],[x+l,bottom,near]],panelColor,.04);
            insert([[side,top,depth-.045],[side,top,depth+.045],[side,bottom,depth+.045],[side,bottom,depth-.045]],sideColor,0);
            insert([[x+l,top,depth-.045],[x+r,top,depth-.045],[x+r,top,depth+.045],[x+l,top,depth+.045]],capColor,.04);
          }
        }
      }
      if (tile.kind === 'rock' && row===0 && col===0) {
        const x=col+.51,z=row+.51;
        const strip=(a,b,width,color)=>{
          const dx=cy*width, dz=-sy*width;
          insert([[a[0]-dx,a[1],a[2]-dz],[a[0]+dx,a[1],a[2]+dz],[b[0]+dx,b[1],b[2]+dz],[b[0]-dx,b[1],b[2]-dz]],color,0);
        };
        const fork=[x-.04,height+.33,z];
        strip([x,height,z],fork,.048,'#806c71');
        for (const [dx,dz,h,r] of [[-.21,.04,.57,.24],[.19,.08,.64,.22],[.03,-.10,.76,.23]]) {
          const tip=[x+dx,height+h,z+dz];
          strip(fork,tip,.023,'#927673');
          const ring=[];
          for (let k=0;k<6;k++) {
            const angle=k*Math.PI/3+.28;
            ring.push([tip[0]+Math.cos(angle)*r,tip[1],tip[2]+Math.sin(angle)*r]);
          }
          for (let k=0;k<6;k++) {
            const a=ring[k], b=ring[(k+1)%6];
            const edgeLight=Math.cos((k+.5)*Math.PI/3)*.06;
            insert([a,b,[tip[0]-.03,tip[1]+.13,tip[2]]],evening?'#cc9c9a':'#b6ba8d',edgeLight);
            insert([b,a,[tip[0],tip[1]-.12,tip[2]]],evening?'#a07888':'#839c91',edgeLight);
          }
        }
      } else if (tile.kind === 'rock' && (row === 0 || row === size-1) && (index%3 === 0 || col === size-1)) {
        const x=col+.5, z=row+.5;
        const eave=height+.46+(index%3)*.065;
        const wallBottom=height+.14;
        for (const dx of [-.17,.16]) {
          const postX=x+dx, postZ=z+Math.sign(cy)*.14;
          insert([[postX-.02,wallBottom,postZ],[postX+.02,wallBottom,postZ],[postX+.02,height,postZ],[postX-.02,height,postZ]],'#614a3e',.03);
        }
        if (cy > 0) insert([[x-.21,eave,z+.16],[x+.21,eave,z+.16],[x+.21,wallBottom,z+.16],[x-.21,wallBottom,z+.16]],'#8d7055',.05,'water');
        if (cy < 0) insert([[x+.21,eave,z-.16],[x-.21,eave,z-.16],[x-.21,wallBottom,z-.16],[x+.21,wallBottom,z-.16]],'#8d7055',0,'water');
        const wallX=x+Math.sign(sy)*.212;
        insert([[wallX,eave,z-.16],[wallX,eave,z+.16],[wallX,wallBottom,z+.16],[wallX,wallBottom,z-.16]],'#745b50',-.05,'water');
        const lanternZ=z+Math.sign(cy)*.168;
        for (const dx of [-.115,.025]) {
          insert([[x+dx,eave-.07,lanternZ],[x+dx+.082,eave-.07,lanternZ],[x+dx+.082,eave-.19,lanternZ],[x+dx,eave-.19,lanternZ]],'#f9c983',.2);
        }
        const w=x-.37, e=x+.37, ridge=eave+.20;
        // Two roof pitches and a flared drip edge catch different light as the board turns.
        for (const side of [-1,1]) {
          if (side*cy*cp < -.48) continue;
          const knee=z+side*.19, lip=z+side*.29;
          insert([[w+.07,ridge,z],[e-.07,ridge,z],[e-.025,eave+.03,knee],[w+.025,eave+.03,knee]],side>0?'#344d58':'#526974',.12,'roof');
          insert([[w+.025,eave+.03,knee],[e-.025,eave+.03,knee],[e,eave+.045,lip],[w,eave+.045,lip]],'#536f77',.13,'roof');
        }
      }
    }
    faces.sort((a,b) => a.distance - b.distance);
    for (const { points,color,light,kind,top } of faces) {
      riverArt.facet(ctx,points,color,light);
      if (kind) tileLines(points,kind,top);
    }

    for (const item of projected) {
      const [a,b] = item.ends;
      const wet = item.type === 'water';
      const joined = item.type === view;
      const near = Math.max(0,1-item.gap/26);
      const points = joined && !wet ? [tops[bridge.tiles[0]],a,b,tops[bridge.tiles[1]]] : [a,b];
      const color = wet ? '#a5eee0' : '#ffcf88';
      riverArt.seam(ctx,points,near,color,joined,wet);
      for (const [x,y] of item.ends) riverArt.mark(ctx,x,y,joined ? 9 : 6,color,joined,wet);
    }

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 15px system-ui';
    for (const [index, tile] of cells.entries()) {
      const [x,y] = tops[index];
      if (trailFlash && tile.traced) {
        const pulse = Math.max(0,1-Math.abs(trailFlash-(tile.symbol === 'u' ? .24 : .67))*5);
        if (pulse) {
          ctx.save();
          ctx.globalAlpha = pulse;
          riverArt.glow(ctx,x,y,27,'#ffe2a18a','#ffc47445');
          ctx.restore();
        }
      }
      if (tile.symbol === '+') {
        ctx.fillStyle = tile.kind === 'land' && imprint ? imprint.style.ink : '#f0c794';
        ctx.fillText(tile.kind === 'land' ? '///' : '╱', x, y);
      } else if (tile.kind === 'gap') {
        ctx.fillStyle = '#ffe1a6'; ctx.fillText(tile.symbol === 'u' ? 'Ⅰ' : 'Ⅱ',x,y);
      }
      if (tile.matching) riverArt.mark(ctx,x+12,y+4,8,'#ffe4aa',true);
      if (tile.lamp) riverArt.ferryLamp(ctx,x-10,y-8,.47,tile.lamp.lit,tile.lamp.notches);
    }
    if (options.length) {
      for (const { index, type } of options) {
        const [x,y] = tops[index];
        if (type === 'cut') {
          ctx.setLineDash([4,3]); ctx.lineWidth=2; ctx.strokeStyle='#ffda91'; ctx.strokeRect(x-16,y-14,32,28); ctx.setLineDash([]);
        } else {
          riverArt.glow(ctx,x,y,17,'#ffe4abb8','#fbd39231');
          riverArt.path(ctx,[[x,y-6],[x+5,y],[x,y+6],[x-5,y]]);
          ctx.fillStyle='#fff0c3';
          ctx.fill();
        }
      }
    }
    for (const {index,dr,dc} of imprint?.exits ?? []) {
      const angle=Math.atan2((dc*sy+dr*cy)*sp,dc*cy-dr*sy);
      const [x,y]=tops[index];
      ctx.save();
      ctx.translate(x+Math.cos(angle)*18,y+Math.sin(angle)*18);
      ctx.rotate(angle);
      ctx.beginPath(); ctx.arc(0,0,9,0,Math.PI*2);
      ctx.fillStyle='#183f41'; ctx.fill();
      riverArt.path(ctx,[[5,0],[-3,-4],[-3,4]]);
      ctx.fillStyle='#cff7db'; ctx.fill();
      ctx.restore();
    }
    const [x,y] = tops[position];
    const originPoint = travel && tops[travel.from];
    if (originPoint) {
      const t = travel.t;
      riverArt.child(ctx,originPoint[0]+(x-originPoint[0])*t,originPoint[1]+(y-originPoint[1])*t-Math.sin(Math.PI*t)*3,.72);
    } else riverArt.child(ctx,x,y,.72);
    ctx.textAlign='start';
    ctx.fillStyle='#344856';
    ctx.font='14px system-ui';
    ctx.fillText(imprint?.label ?? (form < .45 ? '平面印版' : '立体木版'), 13, 480);
    if(form<1 && flatArtwork){
      ctx.save();ctx.globalAlpha=(1-form)**1.32;ctx.drawImage(flatArtwork,0,0,500,500);ctx.restore();
    }

    targets = [{ index: position, point:tops[position] }, ...options.map(option => ({ index:option.index, point:tops[option.index] }))];
  }

  function stop() {
    cancelAnimationFrame(frame);
    cancelDragFrame();
    cancelAnimationFrame(settleFrame);
    visible = false;
    changing = false;
    if (view) { view = null; reportAlignment(null); }
    if (pointer && canvas.hasPointerCapture(pointer.id)) canvas.releasePointerCapture(pointer.id);
    pointer = undefined;
    canvas.dataset.dragging = 'false';
  }

  function setForm(raised, animate, done = () => {}) {
    cancelAnimationFrame(frame);
    cancelDragFrame();
    cancelAnimationFrame(settleFrame);
    visible = true;
    changing = animate && !reducedMotion.matches;
    const destination = raised ? 1 : 0;
    const from = changing ? 1 - destination : destination;
    form = from;
    draw();
    if (!changing) { if (!raised) stop(); done(); return; }
    const start = performance.now();
    function paint(time) {
      const t = Math.min(1, Math.max(0, (time - start) / 670));
      form = from + (destination - from) * (t*t*(3 - 2*t));
      draw();
      if (t < 1) frame = requestAnimationFrame(paint);
      else { changing = false; if (!raised) stop(); done(); }
    }
    frame = requestAnimationFrame(paint);
  }

  function cancelDragFrame() {
    if (dragFrame) cancelAnimationFrame(dragFrame);
    dragFrame = 0;
  }

  function updateOrbit(event) {
    const dx=event.clientX-pointer.x, dy=event.clientY-pointer.y;
    yaw = pointer.yaw + dx / pointer.width * Math.PI * 2;
    pitch = Math.min(1.19,Math.max(.22,pointer.pitch-dy/pointer.width*2.7));
  }

  function settleBridge() {
    if (!currentBridge || bridgeDistance > 13 || form < .999) return;
    const { from,to } = currentBridge;
    const sign = from[1] > to[1] ? 1 : -1;
    const [dx,dy,dz] = from.map((value,index) => sign*(value-to[index]));
    const targetYaw = Math.atan2(dx,dz);
    const targetPitch = Math.atan2(dy,Math.hypot(dx,dz));
    const turn = Math.atan2(Math.sin(targetYaw-yaw),Math.cos(targetYaw-yaw));
    const rise = targetPitch-pitch;
    if (Math.abs(turn)>.28 || Math.abs(rise)>.35) return;
    if (reducedMotion.matches || Math.hypot(turn,rise)<.024) {
      yaw = targetYaw;
      pitch = targetPitch;
      draw();
      return;
    }
    const started = performance.now(), priorYaw = yaw, priorPitch = pitch;
    function paint(now) {
      const t = Math.min(1,(now-started)/155);
      const ease = 1-(1-t)**3;
      yaw = priorYaw+turn*ease;
      pitch = priorPitch+rise*ease;
      draw();
      if (t<1) settleFrame=requestAnimationFrame(paint);
    }
    settleFrame=requestAnimationFrame(paint);
  }

  canvas.addEventListener('pointerdown', event => {
    if (changing || pointer || event.button !== 0) return;
    cancelAnimationFrame(settleFrame);
    const width = canvas.getBoundingClientRect().width;
    pointer = {id:event.pointerId, x:event.clientX, y:event.clientY, width, yaw, pitch, drag:false};
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener('pointermove', event => {
    if (!pointer || event.pointerId !== pointer.id) return;
    const sample = event.getCoalescedEvents?.().at(-1) ?? event;
    const dx=sample.clientX-pointer.x, dy=sample.clientY-pointer.y;
    if (!pointer.drag && Math.hypot(dx,dy)<5) return;
    pointer.drag = true;
    canvas.dataset.dragging = 'true';
    updateOrbit(sample);
    if (!dragFrame) dragFrame = requestAnimationFrame(() => {
      dragFrame = 0;
      draw();
    });
  });
  canvas.addEventListener('pointerup', event => {
    if (!pointer || event.pointerId !== pointer.id) return;
    const { drag } = pointer;
    if (drag) updateOrbit(event);
    cancelDragFrame();
    pointer = undefined;
    canvas.dataset.dragging = 'false';
    if (drag) {
      draw();
      settleBridge();
      return;
    }
    const rect = canvas.getBoundingClientRect();
    const x=(event.clientX-rect.left)*500/rect.width, y=(event.clientY-rect.top)*500/rect.height;
    const closest = targets.map(target => ({ ...target, distance:Math.hypot(x-target.point[0],y-target.point[1]) }))
      .sort((a,b)=>a.distance-b.distance)[0];
    if (closest && closest.distance < 27) selectTile(closest.index);
  });
  for (const kind of ['pointercancel','lostpointercapture']) canvas.addEventListener(kind, event => {
    if (pointer?.id !== event.pointerId) return;
    cancelDragFrame();
    pointer = undefined;
    canvas.dataset.dragging = 'false';
    draw();
  });

  function nudge(yawStep,pitchStep) {
    if (!visible || changing || pointer) return false;
    cancelAnimationFrame(settleFrame);
    const wasClear = view===null;
    yaw += yawStep;
    pitch = Math.min(1.19,Math.max(.22,pitch+pitchStep));
    draw();
    if (wasClear) settleBridge();
    return true;
  }

  function resetCamera() {
    cancelAnimationFrame(settleFrame);
    yaw=startYaw;
    pitch=startPitch;
    draw();
  }

  return { draw, setForm, stop, nudge, resetCamera };
}
