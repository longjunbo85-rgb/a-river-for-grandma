'use strict';

// Geometry stays in woodblock coordinates, shared with picking and the optical joins.
function makeRiverModel(faces, width, height) {
  const surface=document.createElement('canvas');
  surface.width=width; surface.height=height;
  const gl=surface.getContext('webgl',{alpha:true,antialias:true,premultipliedAlpha:true});
  if (!gl) return null;
  const vertex=`
    precision highp float;
    attribute vec3 pos, normal, pigment;
    attribute float material, part;
    uniform vec4 camera;
    uniform vec4 pose;
    uniform vec2 viewport, ferry;
    uniform float shadowPass;
    varying vec3 world, norm, color, shadowUV;
    varying float mat;
    void main(){
      vec3 p=pos,n=normal;
      if(part>0.5 && part<1.5){
        float c=cos(pose.z),s=sin(pose.z);
        mat2 swivel=mat2(c,s,-s,c);
        p.xz=swivel*(p.xz-vec2(3.62,4.02))+vec2(3.62,4.02);
        n.xz=swivel*n.xz;
      } else if(part>2.5){float opened=clamp(pose.z/1.570796,0.,1.);p.y+=.33*(part<3.5?1.-opened:opened);}
      else if(part>1.5){p.xz+=ferry;}
      world=p;norm=n;color=pigment;mat=material;
      vec3 l=p-vec3(3.,1.,2.8);
      vec3 lightProjection=vec3(dot(l,vec3(.8,0.,-.6))*.205,
        dot(l,vec3(-.48,.6,-.64))*.245,-dot(l,vec3(.36,.8,.48))*.16);
      shadowUV=lightProjection*.5+.5;
      if(shadowPass>.5){gl_Position=vec4(lightProjection,1.);return;}
      vec3 d=p-vec3(3.15,.92,2.85);
      float sweep=clamp(pose.x+sin(pose.x*3.14159)*.12*(1.-p.z*.38),0.,1.);
      d.y*=sweep;
      float depth=dot(d.xz,camera.yx);
      vec2 xy=vec2(d.x*camera.x-d.z*camera.y,d.y*camera.z-depth*camera.w);
      gl_Position=vec4(xy*pose.y*170./viewport+vec2(0.,-.01),
        -(depth*camera.z+d.y*camera.w+p.y*.007)/12.-(material>4.5?.00055:0.),1.);
    }`;
  const fragment=`
    precision highp float;
    varying vec3 world,norm,color,shadowUV;
    varying float mat;
    uniform float shadowPass;
    uniform vec4 pose;
    uniform sampler2D depths;
    float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
    void main(){
      if(shadowPass>.5){float z=gl_FragCoord.z; gl_FragColor=vec4(floor(z*255.)/255.,fract(z*255.),0.,1.);return;}
      vec3 n=normalize(norm),light=normalize(vec3(.36,.8,.48));
      float illumination=max(dot(n,light),0.);
      float shade=0.;
      for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++){
        vec2 z=texture2D(depths,shadowUV.xy+vec2(float(i),float(j))*1.65/1024.).rg;
        shade+=step(z.x+z.y/255.+.0015+.0011*(1.-illumination),shadowUV.z)/9.;
      }
      vec2 uv=abs(n.y)>.6?world.xz:vec2(world.x+world.z,world.y);
      float speck=hash(floor(uv*104.))-.5;
      vec3 c=color;
      if(mat<.5){
        float bedding=sin(uv.y*61.+sin(uv.x*15.)*.58);
        c*=1.+.035*speck+.017*bedding;
        if(abs(n.y)<.35){
          vec2 course=vec2(uv.x*3.2,uv.y*4.2);
          course.x+=mod(floor(course.y),2.)*.47;
          vec2 edge=abs(fract(course)-.5);
          float mortar=smoothstep(.46,.5,max(edge.x,edge.y));
          c*=1.-.12*mortar+.052*(hash(floor(course))-.5);
        }
      }else if(mat<1.5){
        float grain=sin(uv.y*115.+sin(uv.x*4.+uv.y*16.)*2.);
        c*=1.+.053*grain+.04*speck;
      }else if(mat<2.5){
        float ripple=sin(uv.y*102.+sin(uv.x*11.+pose.w)*1.6);
        c+=vec3(.045,.075,.064)*smoothstep(.82,1.,ripple)*(.6+.4*sin(uv.x*20.-pose.w));
      }
      vec3 lit=c*(vec3(.65,.72,.79)+illumination*vec3(.43,.36,.28));
      lit=mix(lit,lit*vec3(.69,.76,.82),shade);
      vec3 lantern=vec3(2.33,2.46,1.28)-world;
      vec3 light2=vec3(5.46,3.31,1.21)-world;
      float amber=.075/(.40+dot(lantern,lantern)*5.)+.072/(.4+dot(light2,light2)*5.);
      lit+=vec3(1.,.50,.16)*amber;
      if(mat>2.5 && mat<3.5)lit=c*1.09;
      if(mat>4.5)lit=mix(lit,c,.55);
      float ink=dot(lit,vec3(.25,.56,.19));
      vec3 printed=mix(vec3(.20,.29,.28),vec3(.89,.79,.60),smoothstep(.10,.88,ink));
      float grainFront=smoothstep(.02,.80,pose.x+sin(pose.x*3.14159)*(.23-world.z*.09));
      vec3 finish=mix(printed,lit,grainFront);
      float ridge=max(0.,1.-abs(world.y-(pose.x*5.-.45))/.21);
      finish+=vec3(.090,.061,.025)*ridge*sin(pose.x*3.14159);
      gl_FragColor=vec4(finish,1.);
    }`;
  function compile(type,source){
    const shader=gl.createShader(type);gl.shaderSource(shader,source);gl.compileShader(shader);
    if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(shader));
    return shader;
  }
  const program=gl.createProgram();
  gl.attachShader(program,compile(gl.VERTEX_SHADER,vertex));
  gl.attachShader(program,compile(gl.FRAGMENT_SHADER,fragment));
  gl.linkProgram(program);
  if(!gl.getProgramParameter(program,gl.LINK_STATUS))return null;
  gl.useProgram(program);
  const loc=Object.fromEntries(['camera','pose','viewport','ferry','depths','shadowPass'].map(k=>[k,gl.getUniformLocation(program,k)]));
  const fill=[],lines=[];
  const rgb=hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255);
  for(const face of faces){
    const vertices=face.vertices, base=rgb(face.color), norm=face.normal;
    const part=face.rotating?1:face.ferry?2:face.lock?face.lock+2:0;
    const type=face.glow||face.emissive?3:face.water?2:base[0]>base[2]*1.16?1:0;
    const vertexData=(p,c,type)=>[...p,...norm,...c,type,part];
    for(let n=1;n<vertices.length-1;n++)
      for(const point of [vertices[0],vertices[n],vertices[n+1]])fill.push(...vertexData(point,base,type));
    for(const [a,b,pigment] of face.detail||[]){
      const opacity=pigment.length===9?parseInt(pigment.slice(7),16)/255:1;
      const ink=rgb(pigment).map((v,i)=>base[i]+(v-base[i])*opacity);
      lines.push(...vertexData(a,ink,5),...vertexData(b,ink,5));
    }
  }
  const buffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
  gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(fill.concat(lines)),gl.STATIC_DRAW);
  const solidCount=fill.length/11,detailCount=lines.length/11;
  for(const [name,size,offset] of [['pos',3,0],['normal',3,3],['pigment',3,6],['material',1,9],['part',1,10]]){
    const id=gl.getAttribLocation(program,name);gl.enableVertexAttribArray(id);gl.vertexAttribPointer(id,size,gl.FLOAT,false,44,offset*4);
  }
  const shadow=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,shadow);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1024,1024,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
  for(const [key,val] of [[gl.TEXTURE_MIN_FILTER,gl.NEAREST],[gl.TEXTURE_MAG_FILTER,gl.NEAREST],[gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE],[gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE]])gl.texParameteri(gl.TEXTURE_2D,key,val);
  const depth=gl.createRenderbuffer();gl.bindRenderbuffer(gl.RENDERBUFFER,depth);
  gl.renderbufferStorage(gl.RENDERBUFFER,gl.DEPTH_COMPONENT16,1024,1024);
  const fb=gl.createFramebuffer();gl.bindFramebuffer(gl.FRAMEBUFFER,fb);
  gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,shadow,0);
  gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,depth);
  if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)return null;
  gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);
  let lastShadow='';
  let usable=true;
  surface.addEventListener('webglcontextlost',()=>{usable=false;});
  return function render(ctx,basis,lift,zoom,angle,offset,time){
    if(!usable||gl.isContextLost())return false;
    gl.uniform4fv(loc.camera,basis);gl.uniform4f(loc.pose,lift,zoom,angle,time);
    gl.uniform2f(loc.viewport,width,height);gl.uniform2fv(loc.ferry,offset);
    const key=[angle,...offset].join(',');
    if(lastShadow!==key){
      gl.bindFramebuffer(gl.FRAMEBUFFER,fb);gl.viewport(0,0,1024,1024);
      gl.bindTexture(gl.TEXTURE_2D,null);gl.uniform1f(loc.shadowPass,1);
      gl.clearColor(1,1,1,1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLES,0,solidCount);lastShadow=key;
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.viewport(0,0,width,height);
    gl.bindTexture(gl.TEXTURE_2D,shadow);gl.uniform1f(loc.shadowPass,0);
    gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLES,0,solidCount);gl.drawArrays(gl.LINES,solidCount,detailCount);
    ctx.drawImage(surface,0,0);return true;
  };
}
