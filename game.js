(() => {
  const canvas = document.querySelector('#gameCanvas');
  const ctx = canvas.getContext('2d');
  const $ = (s) => document.querySelector(s);
  const startOverlay = $('#startOverlay'), resultOverlay = $('#resultOverlay');
  const controls = { left:false, right:false, accelerate:false, brake:false };
  const game = { running:false, paused:false, distance:0, speed:0, x:0, health:100, cargo:false, score:0, elapsed:0, traffic:[], spawn:0, roadScroll:0, toastTimer:0, last:0, complete:false };
  let W=600,H=700,dpr=1, soundOn=true, audio=null;
  const rand=(a,b)=>a+Math.random()*(b-a);
  const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));

  function resize(){
    const r=canvas.getBoundingClientRect(); if(!r.width||!r.height)return;
    dpr=Math.min(window.devicePixelRatio||1,2); W=r.width; H=r.height;
    canvas.width=Math.round(W*dpr); canvas.height=Math.round(H*dpr);
    ctx.setTransform(dpr,0,0,dpr,0,0);
  }
  new ResizeObserver(resize).observe(canvas); window.addEventListener('resize',resize); resize();

  function showToast(text){const t=$('#toast');t.textContent=text;t.classList.add('show');game.toastTimer=2.2;}
  function updateHud(){
    $('#speed').textContent=Math.round(game.speed);
    $('#distance').textContent=(game.distance/1000).toFixed(1);
    const delivered=game.complete;
    $('#cargoStatus').textContent=delivered?'DELIVERED':game.cargo?'ON BOARD':'EMPTY';
    $('#conditionText').textContent=`${Math.round(game.health)}%`;
    $('#healthBar').style.width=`${game.health}%`;
    $('#healthBar').style.background=game.health<35?'#ff785f':'#c9f461';
    $('#objective').textContent=delivered?'DELIVERY COMPLETE':game.cargo?'DELIVER THE CARGO':'PICK UP CARGO';
    $('#missionLabel').textContent=delivered?'COMPLETE':game.cargo?'DELIVERY STOP':'NEXT STOP';
    $('#missionText').textContent=delivered?'Shipment delivered':game.cargo?'Deliver the shipment':'Pick up cargo';
    $('#missionIcon').textContent=delivered?'✓':game.cargo?'⌂':'↗';
    $('#tipText').textContent=game.health<40?'Careful! Your truck is running low.':'Smooth driving keeps your cargo safe.';
  }
  function reset(){
    Object.assign(game,{running:true,paused:false,distance:0,speed:0,x:0,health:100,cargo:false,score:0,elapsed:0,traffic:[],spawn:.5,roadScroll:0,toastTimer:0,complete:false,last:performance.now()});
    startOverlay.classList.add('hidden');resultOverlay.classList.add('hidden');$('#pauseBtn').textContent='Ⅱ';updateHud();requestAnimationFrame(frame);
  }
  function endRun(success){
    game.running=false;game.complete=success;
    updateHud();
    $('#resultIcon').textContent=success?'✦':'↻';
    $('#resultKicker').textContent=success?'DELIVERY COMPLETE':'RUN ENDED';
    $('#resultTitle').innerHTML=success?'Nice<br>driving.':'One more<br>run?';
    $('#resultCopy').textContent=success?'Your cargo made it safely. A job well done.':'The road got the better of you. Take another shot.';
    $('#resultScore').textContent=String(Math.max(0,Math.round(game.score+(success?500:0))).toString().padStart(4,'0'));
    resultOverlay.classList.remove('hidden');
  }
  function togglePause(){
    if(!game.running)return;
    game.paused=!game.paused;$('#pauseBtn').textContent=game.paused?'▶':'Ⅱ';
    if(!game.paused){game.last=performance.now();requestAnimationFrame(frame)}else showToast('PAUSED — TAP ▶ TO RESUME');
  }

  function roundRect(c,x,y,w,h,r){c.beginPath();c.roundRect(x,y,w,h,r);}
  function drawBackground(dt){
    const roadW=Math.min(W*.66,470), left=(W-roadW)/2, right=left+roadW;
    ctx.fillStyle='#74815a';ctx.fillRect(0,0,W,H);
    // subtly varied ground panels and roadside dashes
    const drift=game.roadScroll%150;
    for(let y=-150+drift;y<H+150;y+=150){
      ctx.fillStyle='#819067';ctx.fillRect(0,y,left-16,80);
      ctx.fillStyle='#707d56';ctx.fillRect(right+16,y+35,W-right,92);
      for(let side of [-1,1]){
        const x=side<0?left-22:right+22, yy=y+40;
        ctx.fillStyle='#c2b889';ctx.fillRect(x-1,yy,2,18);
        ctx.fillStyle='#d5cc9d';ctx.fillRect(x-5,yy-3,10,5);
      }
    }
    // shoulders and asphalt
    ctx.fillStyle='#c0b994';ctx.fillRect(left-15,0,15,H);ctx.fillRect(right,0,15,H);
    ctx.fillStyle='#454b48';ctx.fillRect(left,0,roadW,H);
    ctx.fillStyle='#4b514d';ctx.fillRect(left+3,0,roadW-6,H);
    // road edge lines
    ctx.fillStyle='#e2ddc7';ctx.fillRect(left+10,0,3,H);ctx.fillRect(right-13,0,3,H);
    // lane markings
    const dashH=38,gap=32, offset=game.roadScroll%(dashH+gap);
    ctx.fillStyle='#cecdb2';
    for(let y=-dashH+offset;y<H;y+=dashH+gap)ctx.fillRect(W/2-2,y,4,dashH);
    // roadside shrubs, smoothly scrolling
    for(let side of [-1,1]){
      for(let i=0;i<8;i++){
        const yy=((i*113+game.roadScroll*1.35)%(H+80))-35;
        const xx=side<0?left-26-(i%3)*15:right+27+(i%3)*15;
        ctx.fillStyle=i%2?'#566c49':'#637950';ctx.beginPath();ctx.ellipse(xx,yy,8+(i%3)*2,5,0,0,Math.PI*2);ctx.fill();
        ctx.fillStyle='#87916a';ctx.beginPath();ctx.arc(xx-2,yy-1,2,0,Math.PI*2);ctx.fill();
      }
    }
    return {left,right,roadW};
  }
  function drawTruck(x,y,scale,color='#d9f36a',isPlayer=false){
    ctx.save();ctx.translate(x,y);ctx.scale(scale,scale);
    // soft shadow
    ctx.fillStyle='#17201977';roundRect(ctx,-19, -31,42,76,8);ctx.fill();
    if(isPlayer){
      // cargo flatbed
      ctx.fillStyle='#28342d';roundRect(ctx,-15,-28,30,39,4);ctx.fill();
      ctx.fillStyle='#b8c0a3';roundRect(ctx,-12,-25,24,32,3);ctx.fill();
      ctx.strokeStyle='#8c967f';ctx.lineWidth=1;for(let i=-1;i<=1;i++){
        ctx.beginPath();ctx.moveTo(-10,-19+i*8);ctx.lineTo(10,-19+i*8);ctx.stroke();
      }
      if(game.cargo){ctx.fillStyle='#c99a51';roundRect(ctx,-10,-22,20,20,2);ctx.fill();ctx.strokeStyle='#e2bd76';ctx.strokeRect(-7,-19,14,14)}
      ctx.fillStyle=color;roundRect(ctx,-15,8,30,25,6);ctx.fill();
      ctx.fillStyle='#eff6d3';roundRect(ctx,-11,11,22,10,4);ctx.fill();
      ctx.fillStyle='#28342c';roundRect(ctx,-10,22,20,6,2);ctx.fill();
      ctx.fillStyle='#fff4c0';ctx.fillRect(-13,30,6,3);ctx.fillRect(7,30,6,3);
      ctx.fillStyle='#ee6952';ctx.fillRect(-13,8,5,3);ctx.fillRect(8,8,5,3);
      // wheels
      ctx.fillStyle='#222722';for(let yy of [-20,4,22]){roundRect(ctx,-18,yy,4,9,2);ctx.fill();roundRect(ctx,14,yy,4,9,2);ctx.fill()}
      ctx.strokeStyle='#ffffff4a';ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(0,12);ctx.lineTo(0,20);ctx.stroke();
    }else{
      ctx.fillStyle=color;roundRect(ctx,-14,-24,28,52,7);ctx.fill();
      ctx.fillStyle='#d6e0d2';roundRect(ctx,-10,-17,20,12,4);ctx.fill();
      ctx.fillStyle='#202a26';roundRect(ctx,-10,7,20,10,3);ctx.fill();
      ctx.fillStyle='#fff2b6';ctx.fillRect(-11,24,5,3);ctx.fillRect(6,24,5,3);
      ctx.fillStyle='#e76f5a';ctx.fillRect(-12,-23,5,3);ctx.fillRect(7,-23,5,3);
      ctx.fillStyle='#222722';for(let yy of [-16,10]){roundRect(ctx,-17,yy,4,8,2);ctx.fill();roundRect(ctx,13,yy,4,8,2);ctx.fill()}
    }
    ctx.restore();
  }
  function drawStop(worldX,worldY,type){
    const x=W/2+worldX*(Math.min(W*.66,470)*.5), y=worldY;
    const pulsing=1+Math.sin(game.elapsed*5)*.07;
    if(y>-100&&y<H+100){
      ctx.save();ctx.translate(x,y);ctx.scale(pulsing,pulsing);
      ctx.fillStyle='#d8fa68';ctx.globalAlpha=.16;ctx.beginPath();ctx.arc(0,0,39,0,Math.PI*2);ctx.fill();ctx.globalAlpha=1;
      ctx.strokeStyle='#d8fa68';ctx.lineWidth=2;ctx.beginPath();ctx.arc(0,0,25,0,Math.PI*2);ctx.stroke();
      ctx.fillStyle='#d8fa68';roundRect(ctx,-20,-20,40,40,11);ctx.fill();
      ctx.fillStyle='#26321d';ctx.font='bold 22px Manrope';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(type==='pickup'?'▣':'⌂',0,1);
      ctx.fillStyle='#eff8d7';ctx.font='500 9px DM Mono';ctx.fillText(type==='pickup'?'PICKUP':'DELIVERY',0,42);
      ctx.restore();
    }
  }
  function drawRoadside(){
    // tiny route markers near the verges
    const p=(game.roadScroll*1.2)%(H+250)-110;
    const left=(W-Math.min(W*.66,470))/2;
    const x=left-49,y=p;
    ctx.fillStyle='#e9e3ce';roundRect(ctx,x-14,y-20,28,40,4);ctx.fill();
    ctx.fillStyle='#354237';ctx.font='bold 7px DM Mono';ctx.textAlign='center';ctx.fillText('08',x,y-3);ctx.fillText('RTE',x,y+7);
  }
  function draw(){
    if(!W||!H)return;
    const {left,right,roadW}=drawBackground();
    drawRoadside();
    const deliveryAt=1350,pickupAt=420;
    const activeAt=game.cargo?deliveryAt:pickupAt;
    const remaining=activeAt-game.distance;
    if(remaining<300&&remaining>-95){
      const y=H*.25+remaining*.58;
      drawStop(0,y,game.cargo?'delivery':'pickup');
    }
    for(const car of game.traffic){
      const px=W/2+car.lane*roadW*.36;
      drawTruck(px,car.y,car.size,car.color,false);
    }
    const playerPx=W/2+game.x*roadW*.5;
    drawTruck(playerPx,H*.72,1.08,'#d7f268',true);
  }
  function spawnCar(){
    const lanes=[-.64,0,.64];let lane=lanes[Math.floor(Math.random()*lanes.length)];
    if(Math.abs(lane-game.x*1.4)<.28)lane=lanes[(lanes.indexOf(lane)+1+Math.floor(Math.random()*2))%3];
    game.traffic.push({lane,y:-65,speed:rand(20,54),size:rand(.8,1),color:['#e87a60','#d7d2c2','#62a5a0','#d3ac68','#93a5b7'][Math.floor(Math.random()*5)]});
  }
  function update(dt){
    if(!game.running||game.paused)return;
    game.elapsed+=dt;
    let target=game.speed;
    if(controls.accelerate)target+=76*dt;
    else target-=22*dt;
    if(controls.brake)target-=100*dt;
    game.speed=clamp(target,0,128);
    const steering=(controls.right?1:0)-(controls.left?1:0);
    game.x+=steering*dt*(.74+game.speed/180);
    game.x=clamp(game.x,-1.23,1.23);
    game.distance+=game.speed*dt/3.6;
    game.roadScroll+=game.speed*dt*.94;
    game.score+=game.speed*dt*.32;
    if(Math.abs(game.x)>.91){game.health-=dt*(5+game.speed*.05);game.speed=Math.max(0,game.speed-16*dt)}
    game.spawn-=dt;
    if(game.spawn<=0){spawnCar();game.spawn=rand(1.05,1.9)*(1.12-game.speed/300)}
    game.traffic=game.traffic.filter(car=>car.y<H+100);
    for(const car of game.traffic){
      car.y+=(57+game.speed*.58-car.speed)*dt;
      const px=car.lane;
      if(car.y>H*.72-27&&car.y<H*.72+28&&Math.abs(game.x-px)<.18){
        car.y=H+120;game.health-=22;game.speed*=.46;game.score=Math.max(0,game.score-45);showToast('CRASH! WATCH THE TRAFFIC');playTone(110,.16,'sawtooth');
      }
    }
    const checkpoint=game.cargo?1350:420;
    if(game.distance>=checkpoint){
      if(!game.cargo){game.cargo=true;game.score+=180;showToast('CARGO SECURED — DELIVER IT!');playTone(680,.13,'sine');}
      else{game.score+=250;updateHud();endRun(true);return;}
    }
    if(game.toastTimer>0){game.toastTimer-=dt;if(game.toastTimer<=0)$('#toast').classList.remove('show')}
    if(game.health<=0){game.health=0;updateHud();endRun(false);return}
    updateHud();
  }
  function frame(now){
    if(!game.running||game.paused)return;
    const dt=Math.min(.04,(now-game.last)/1000||0);game.last=now;
    update(dt);draw();
    if(game.running&&!game.paused)requestAnimationFrame(frame);
  }
  function playTone(freq,duration,type='sine'){
    if(!soundOn)return;
    try{audio=audio||new(window.AudioContext||window.webkitAudioContext)();const osc=audio.createOscillator(),gain=audio.createGain();osc.type=type;osc.frequency.value=freq;gain.gain.setValueAtTime(.035,audio.currentTime);gain.gain.exponentialRampToValueAtTime(.001,audio.currentTime+duration);osc.connect(gain);gain.connect(audio.destination);osc.start();osc.stop(audio.currentTime+duration)}catch(_){ }
  }
  $('#startBtn').addEventListener('click',reset);$('#againBtn').addEventListener('click',reset);$('#pauseBtn').addEventListener('click',togglePause);
  $('#soundBtn').addEventListener('click',()=>{soundOn=!soundOn;$('#soundBtn').innerHTML=soundOn?'♫ <span>SOUND</span>':'♪ <span>MUTED</span>'});
  document.querySelectorAll('[data-control]').forEach(button=>{
    const key=button.dataset.control;
    const down=e=>{e.preventDefault();controls[key]=true;button.classList.add('pressed');button.setPointerCapture?.(e.pointerId)};
    const up=e=>{e.preventDefault();controls[key]=false;button.classList.remove('pressed')};
    button.addEventListener('pointerdown',down);button.addEventListener('pointerup',up);button.addEventListener('pointercancel',up);button.addEventListener('lostpointercapture',up);
  });
  const keyMap={ArrowLeft:'left',a:'left',ArrowRight:'right',d:'right',ArrowUp:'accelerate',w:'accelerate',ArrowDown:'brake',s:'brake'};
  window.addEventListener('keydown',e=>{if(keyMap[e.key]){e.preventDefault();controls[keyMap[e.key]]=true}if(e.key==='Escape'||e.key===' '){e.preventDefault();togglePause()}});
  window.addEventListener('keyup',e=>{if(keyMap[e.key])controls[keyMap[e.key]]=false});
  window.addEventListener('blur',()=>Object.keys(controls).forEach(k=>controls[k]=false));
  draw();
})();
