'use strict';

const riverArt = (() => {
  const turn = Math.PI * 2;

  function gradient(ctx, x, y, xx, yy, colors) {
    const paint = ctx.createLinearGradient(x, y, xx, yy);
    colors.forEach((color, index) => paint.addColorStop(index / (colors.length - 1), color));
    return paint;
  }

  function path(ctx, points) {
    ctx.beginPath();
    ctx.moveTo(points[0][0], points[0][1]);
    for (let i = 1; i < points.length; i++) ctx.lineTo(points[i][0], points[i][1]);
    ctx.closePath();
  }

  const facets = new Map();
  function facet(ctx, points, pigment, light, outline = '#43405934') {
    const key = `${pigment}/${light}`;
    let colors = facets.get(key);
    if (!colors) {
      const rgb = [1,3,5].map(index => parseInt(pigment.slice(index,index+2),16));
      const shade = (factor, tint) => {
        const channels = rgb.map((channel,index) => Math.max(0,Math.min(255,Math.round(channel*factor+tint[index]))));
        return `rgb(${channels.join(',')})`;
      };
      colors = [shade(1.03 + light,[6,5,2]),shade(.98 + light,[2,2,5]),shade(.90 + light,[0,0,9])];
      facets.set(key,colors);
    }
    let upper = Infinity, lower = -Infinity;
    for (const [,y] of points) { upper = Math.min(upper,y); lower = Math.max(lower,y); }
    path(ctx,points);
    ctx.fillStyle = gradient(ctx,0,upper,0,Math.max(upper+.01,lower),colors);
    ctx.fill();
    ctx.strokeStyle = outline;
    ctx.lineWidth = .65;
    ctx.stroke();
  }

  function glow(ctx, x, y, radius, core, rim = '#ffcd861c') {
    const light = ctx.createRadialGradient(x, y, 0, x, y, radius);
    light.addColorStop(0, core);
    light.addColorStop(.48, rim);
    light.addColorStop(1, '#ffcd8600');
    ctx.fillStyle = light;
    ctx.fillRect(x-radius, y-radius, radius*2, radius*2);
  }

  function grain(ctx, width, height, weight, seed) {
    let n = seed;
    const random = () => {
      n = (Math.imul(1664525, n) + 1013904223) >>> 0;
      return n / 4294967296;
    };
    for (let index = 0; index < weight; index++) {
      const x = random() * width;
      const y = random() * height;
      ctx.fillStyle = index % 3 ? '#fff0ce16' : '#080f1b20';
      ctx.fillRect(x, y, .6 + random() * 3.9, .5 + random() * 1.3);
    }
  }

  function riverSky(width, height, hour) {
    const skies = {
      sunset: ['#eaa79a','#ffe4bc','#b1d9c9','#86acb4','#678eaa','#527e93'],
      mist: ['#94b5cd','#e0dcce','#a7d2c9','#91b9bd','#7693ae','#617d95'],
      dusk: ['#596a9b','#edb4a9','#ada9bd','#9295ac','#747f9d','#596c8d']
    };
    const [sky,haze,water,far,middle,near] = skies[hour];
    const canvas=document.createElement('canvas');
    canvas.width=width; canvas.height=height;
    const ctx=canvas.getContext('2d');
    ctx.scale(width, height);
    ctx.fillStyle=gradient(ctx,0,0,.19,1,[sky,haze,water]);
    ctx.fillRect(0,0,1,1);
    // Low sun, distant ridges and bands of river mist belong to the printed landscape.
    ctx.save();
    ctx.scale(height/width,1);
    ctx.beginPath();
    ctx.arc(.81*width/height,.20,.068,0,turn);
    ctx.fillStyle='#fff0caad'; ctx.fill();
    ctx.restore();
    for (const [depth,pigment] of [[0,far],[1,middle],[2,near]]) {
      ctx.beginPath();
      ctx.moveTo(0,1);
      for(let i=0;i<=48;i++) {
        const x=i/48;
        const hollow=.12*Math.sin(Math.PI*x);
        const ridge=.28+depth*.125+hollow+.05*Math.sin(x*13+depth*3)+.036*Math.sin(23*x+depth*1.7)+.019*Math.sin(71*x+depth);
        ctx.lineTo(x,ridge);
      }
      ctx.lineTo(1,1); ctx.closePath();
      ctx.fillStyle=gradient(ctx,0,.27+depth*.12,0,.66+depth*.10,[pigment,haze]);
      ctx.globalAlpha=.42+depth*.06; ctx.fill();
    }
    ctx.globalAlpha=1;
    ctx.fillStyle=gradient(ctx,0,.56,0,1,['#ffffff00',water]);
    ctx.fillRect(0,.56,1,.44);
    for(let i=0;i<32;i++) {
      const x=((i*61+9)%101)/102, y=.61+((i*29)%41)/110;
      ctx.fillStyle=i%3?'#fff7e44a':'#e1f3df80';
      ctx.fillRect(x,y,.01+(i*7%13)*.004,.0016);
    }
    return canvas;
  }

  function shadow(ctx, x, y, width, height, strength = '#050b1088') {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(width, height);
    const occlusion = ctx.createRadialGradient(0, 0, .15, 0, 0, 1);
    occlusion.addColorStop(0, strength);
    occlusion.addColorStop(1, '#050b1000');
    ctx.fillStyle = occlusion;
    ctx.fillRect(-1,-1,2,2);
    ctx.restore();
  }

  function valleyWash(canvas,image,night=false){
    if(!image?.naturalWidth)return;
    const ctx=canvas.getContext('2d'),w=canvas.width,h=canvas.height;
    const scale=Math.max(w/image.naturalWidth,h/image.naturalHeight);
    const iw=image.naturalWidth*scale,ih=image.naturalHeight*scale;
    ctx.save();
    ctx.setTransform(1,0,0,1,0,0);
    ctx.filter='blur(2px) saturate(.58)';
    ctx.drawImage(image,(w-iw)/2-3,(h-ih)*.45-3,iw+6,ih+6);
    ctx.filter='none';
    ctx.fillStyle=gradient(ctx,0,0,w*.24,h,night?['#21344375','#41505f64','#253e4af5']:['#778a8894','#68888870','#304f58f5']);
    ctx.fillRect(0,0,w,h);
    const mist=ctx.createRadialGradient(w*.72,h*.17,0,w*.72,h*.17,w*.52);
    mist.addColorStop(0,night?'#af9c8652':'#e6c8a65e');mist.addColorStop(1,'#c6b9a000');
    ctx.fillStyle=mist;ctx.fillRect(0,0,w,h);ctx.restore();
  }

  function mark(ctx, x, y, radius, color, active, cool = false) {
    glow(ctx,x,y,radius*3.4,cool ? (active?'#95eedca8':'#66c6c174') : (active?'#ffdf99a8':'#ffbd6774'),cool?'#68c8be32':'#ffcd861c');
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, turn);
    ctx.fillStyle = cool ? (active?'#77c9bf9e':'#183f47e9') : (active?'#f4c87a9e':'#492c27e9');
    ctx.fill();
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = color;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x, y, Math.max(1.9, radius*.29), 0, turn);
    ctx.fillStyle = cool ? '#e2fff3' : '#fff1c2';
    ctx.fill();
  }

  function seam(ctx,points,closeness,ink,joined,cool = false) {
    ctx.save();
    ctx.lineJoin='round';
    ctx.lineCap='round';
    ctx.beginPath();
    ctx.moveTo(...points[0].slice(0,2));
    for (const point of points.slice(1)) ctx.lineTo(...point.slice(0,2));
    if (joined) {
      ctx.lineWidth=20;
      ctx.strokeStyle=cool?'#7cebd03b':'#ffbe653b';
      ctx.stroke();
      ctx.lineWidth=10;
      ctx.strokeStyle=cool?'#6fc9bc6b':'#db9a576b';
      ctx.stroke();
      ctx.lineWidth=2.2;
      ctx.strokeStyle=ink;
    } else {
      ctx.setLineDash([3+closeness*2,9-closeness*5]);
      ctx.globalAlpha=.36+closeness*.58;
      ctx.lineWidth=1.35+closeness*2;
      ctx.strokeStyle=ink;
    }
    ctx.stroke();
    ctx.restore();
  }

  function child(ctx, x, y, scale) {
    shadow(ctx, x, y+1, 20*scale, 8*scale);
    ctx.save();
    ctx.translate(x,y);
    ctx.scale(scale,scale);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#242c31';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(-3,-6); ctx.lineTo(-4,0);
    ctx.moveTo(4,-6); ctx.lineTo(5,0);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-5,-18);
    ctx.quadraticCurveTo(0,-21,5,-17);
    ctx.lineTo(9,-5);
    ctx.quadraticCurveTo(1,-2,-8,-6);
    ctx.closePath();
    ctx.fillStyle = gradient(ctx,-8,-14,9,-5,['#82b7b5','#3b656f','#273f55']);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(-1,-20,5.4,0,turn);
    ctx.fillStyle = '#edbd92';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(-2,-22,5.2,Math.PI*.89,Math.PI*2.05);
    ctx.fillStyle = '#22242d';
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(3,-27); ctx.lineTo(4,-12);
    ctx.strokeStyle = '#e1ae70';
    ctx.lineWidth = 1.3;
    ctx.stroke();

    glow(ctx,-3,-35,31,'#f5744742','#eb694423');
    ctx.beginPath();
    ctx.moveTo(-23,-24);
    ctx.bezierCurveTo(-18,-41,5,-50,23,-27);
    ctx.bezierCurveTo(7,-24,-9,-20,-23,-24);
    ctx.closePath();
    ctx.fillStyle = gradient(ctx,-12,-41,6,-22,['#ffb27b','#e1634a','#7a2a33']);
    ctx.fill();
    ctx.strokeStyle = '#ffd3a8b0';
    ctx.lineWidth = .9;
    ctx.stroke();
    ctx.beginPath();
    for (const [rib, height] of [[-19,-23],[-11,-22],[-1,-23],[9,-24],[18,-26]]) {
      ctx.moveTo(-2,-39);
      ctx.quadraticCurveTo(-3+rib*.67,-33,rib,height);
    }
    ctx.strokeStyle = '#79313b9e';
    ctx.lineWidth = .7;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(-2,-39,1.6,0,turn);
    ctx.fillStyle = '#ffe0a5';
    ctx.fill();
    ctx.restore();
  }

  // The cutout in the lamp is repeated on its reflection and on the player's print.
  function ferryLamp(ctx, x, y, scale, lit, notches = 1) {
    ctx.save();
    ctx.translate(x,y);
    ctx.scale(scale,scale);
    const edge = lit ? '#ffe8a9' : '#d6b68a';
    if (lit) glow(ctx,0,0,32,'#ffe5a6a8','#ffc4743e');
    path(ctx,[[-12,-9],[-7,-15],[7,-15],[12,-9],[10,8],[5,13],[-5,13],[-10,8]]);
    ctx.fillStyle = lit ? gradient(ctx,-11,-8,12,8,['#a65132','#fff0af','#e4944e']) : '#33454a';
    ctx.fill();
    ctx.strokeStyle=edge;
    ctx.lineWidth=1.8;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-8,-17); ctx.lineTo(8,-17);
    ctx.moveTo(-7,15); ctx.lineTo(7,15);
    for (let i=0;i<notches;i++) {
      const dx=(i-(notches-1)/2)*7;
      ctx.moveTo(dx,16); ctx.lineTo(dx,22);
    }
    ctx.stroke();
    path(ctx,[[0,-8],[4,0],[0,7],[-4,0]]);
    ctx.fillStyle=lit ? '#fff7d5' : '#ddbb8a';
    ctx.fill();
    ctx.restore();
  }

  function paperRelief() {
    const canvas=document.createElement('canvas');
    canvas.width=360;
    canvas.height=480;
    const ctx=canvas.getContext('2d');
    // Shallow, offset strokes catch the light like uninked pressure on paper.
    for (const [dy,color] of [[1.4,'#fff3d18a'],[0,'#80512d43']]) {
      ctx.save();
      ctx.translate(0,dy);
      ctx.lineWidth=1.1;
      ctx.strokeStyle=color;
      for (let line=0;line<44;line++) {
        const offset=line*7;
        ctx.beginPath();
        ctx.moveTo(-14,116+offset);
        ctx.bezierCurveTo(118,111+offset*.44,98,252+offset*.48,196,242+offset*.48);
        ctx.bezierCurveTo(282,234+offset*.5,224,111+offset*.79,380,58+offset*.83);
        ctx.stroke();
      }
      for (const [x,y,sx,sy] of [[19,20,1,1],[341,20,-1,1],[19,460,1,-1],[341,460,-1,-1]]) {
        ctx.beginPath();
        ctx.moveTo(x,y+sy*15); ctx.lineTo(x,y); ctx.lineTo(x+sx*15,y);
        ctx.stroke();
      }
      ctx.restore();
    }
    return canvas.toDataURL();
  }

  return { gradient, path, facet, glow, grain, riverSky, valleyWash, shadow, mark, seam, child, ferryLamp, paperRelief };
})();
