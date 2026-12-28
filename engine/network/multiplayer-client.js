/**
 * =============================================================================
 * КЛИЕНТ МУЛЬТИПЛЕЕРА (WEBSOCKET) (MultiplayerClient)
 * =============================================================================
 * Отвечает за подключение к серверу, синхронизацию игроков, сущностей, блоков, чата и импорт/экспорт оффлайн-мира.
 * =============================================================================
 */

export class MultiplayerClient {
    /** @param {object} ctx - общий контекст игрового движка */
    constructor(ctx) {
        this.ctx = ctx;
    }

    /** Инициализирует модуль и регистрирует его функции и состояние в ctx */
    init() {
        const ctx = this.ctx;
                ctx.mp = { ws:null, connected:false, remotes:new Map(), lastSend:0, playerId:null, reconnectTimer:null };
                ctx.mpStatus = document.getElementById('mp-status');
                ctx.mpCount = document.getElementById('mp-count');
                ctx.mpSetStatus = function mpSetStatus(t){ if(ctx.mpStatus) ctx.mpStatus.textContent=t; }
                ctx.mpBroadcast = function mpBroadcast(msg){
                    if(!ctx.mp.ws || ctx.mp.ws.readyState!==1) return;
                    msg.from = ctx.mp.playerId;
                    try{ ctx.mp.ws.send(JSON.stringify(msg)); }catch(e){}
                }
                ctx.serializeEntity = function serializeEntity(e){
                    return {netId:e.netId,kind:e.kind,presetKey:e.presetKey,name:e.name,config:e.config||null,
                        x:e.pos.x,y:e.pos.y,z:e.pos.z,yaw:e.yaw,carried:!!e.netCarriedBy,carrier:e.netCarriedBy||null,
                        stepPhase:e.stepPhase||0};
                }
                ctx.ensureRemoteEntity = function ensureRemoteEntity(d){
                    let e=ctx.entities.find(x=>x.netId===d.netId);
                    if(!e){
                        if(d.kind==='anime') e=ctx.spawnAnimeCharacter(d.presetKey, d.x,d.z);
                        else { ctx.spawnSheep(d.x,d.z); e=ctx.entities[ctx.entities.length-1]; }
                        if(!e) return null;
                        e.netId=d.netId;
                    }
                    if(d.kind==='anime' && d.config && JSON.stringify(e.config)!==JSON.stringify(d.config)){
                        e.config=Object.assign({},d.config); ctx.rebuildAnimeEntity(e);
                    }
                    return e;
                }
                ctx.applyMpMessage = function applyMpMessage(m){
                    if(!m) return;
                    if(m.type==='welcome'){
                        if(typeof m.worldSeed === 'number' && m.worldSeed > 0){
                            window._activeWorldSeed = m.worldSeed;
                            ctx.worldSeed = m.worldSeed;
                        }
                        ctx.mp.playerId=m.id;
                        ctx.mpSetStatus('Подключено ('+m.id+')');
                        if(ctx.mpCount) ctx.mpCount.textContent='Игроков: '+(m.count||1);
                        if(m.settings && typeof window.applySharedSettings==='function'){
                            window.applySharedSettings(m.settings);
                        }
                        if(Array.isArray(m.blockMeta)){
                            m.blockMeta.forEach(([k, meta])=>{
                                if(meta && meta.channel) ctx.blockChannels.set(k, meta.channel);
                                if(meta && typeof meta.dir==='number') ctx.cameraDirs.set(k, meta.dir);
                                if(meta && typeof meta.rot==='number' && ctx.blockRotations) ctx.blockRotations.set(k, meta.rot);
                            });
                        }
                        if(Array.isArray(m.jukeboxes) && typeof ctx.setJukeboxTrack==='function'){
                            m.jukeboxes.forEach((item)=>{
                                const [k, u, elapsedSec] = Array.isArray(item) ? item : [item.key, item.url, item.elapsedSec];
                                ctx.setJukeboxTrack(k, u, false, elapsedSec || 0);
                            });
                        }
                        if(Array.isArray(m.blocks)){
                            m.blocks.forEach(([k,v])=>{
                                if(ctx.offlineBlockChanges) ctx.offlineBlockChanges.set(k, v);
                                const [bx,by,bz]=k.split(',').map(Number);
                                if(v===null) ctx.originalRemoveBlockData(bx,by,bz);
                                else ctx.originalSetBlockData(bx,by,bz,v);
                            });
                            if(typeof ctx.revealUndergroundNeighbors==='function'){
                                m.blocks.forEach(([k,v])=>{
                                    if(v===null){
                                        const [bx,by,bz]=k.split(',').map(Number);
                                        ctx.revealUndergroundNeighbors(bx,by,bz);
                                    }
                                });
                            }
                        }
                        if(Array.isArray(m.entities) && m.entities.length > 0){
                            const srvIds = new Set(m.entities.map(d=>d.netId));
                            for(let ei=ctx.entities.length-1; ei>=0; ei--){
                                const le = ctx.entities[ei];
                                if(le && !srvIds.has(le.netId) && le !== ctx.carriedEntity){
                                    if(le.rig && le.rig.root) ctx.scene.remove(le.rig.root);
                                    ctx.entities.splice(ei, 1);
                                }
                            }
                        }
                        (m.entities||[]).forEach(d=>{
                            const e=ctx.ensureRemoteEntity(d); if(!e) return;
                            if(typeof d.x==='number') e.pos.set(d.x,d.y,d.z);
                            if(typeof d.yaw==='number') e.yaw=d.yaw;
                            e.netCarriedBy=d.carrier||null;
                            if(e.kind==='anime' && d.carried && !e._netPose){ctx.setEntitySheepPose(e,true);e._netPose=true;}
                            if(e.kind==='anime' && !d.carried && e._netPose){ctx.setEntitySheepPose(e,false);e._netPose=false;}
                        });
                        (m.girlSkins||[]).forEach(([netId,cfg])=>{
                            const e=ctx.entities.find(x=>x.netId===netId);
                            if(e && e.kind==='anime' && cfg){
                                e.config=Object.assign({},cfg);
                                ctx.rebuildAnimeEntity(e);
                            }
                        });
                        (m.players||[]).forEach(p=>ctx.updateRemotePlayer(p));
                        if(Array.isArray(m.chatHistory)){
                            const box = document.getElementById('chat-messages');
                            if(box){
                                box.innerHTML = '';
                                m.chatHistory.forEach((cm) => {
                                    const div = document.createElement('div');
                                    div.innerHTML = `<b style="color:#7dd3fc">${(cm.nick||'Игрок').replace(/</g,'&lt;')}:</b> ${(cm.text||'').replace(/</g,'&lt;')}`;
                                    box.appendChild(div);
                                });
                                box.scrollTop = box.scrollHeight;
                            }
                        }
                        if(m.boss && typeof ctx.applyServerBossSync==='function'){
                            ctx.applyServerBossSync(m.boss);
                        }
                        if(!m.entities || m.entities.length===0){
                            ctx.mpBroadcast({type:'initEntities', entities:ctx.entities.map(ctx.serializeEntity)});
                        }
                        if((m.players||[]).length > 0){
                            ctx.mpBroadcast({type:'requestSharedSettings'});
                        }
                        if(ctx.player && ctx.player.pos){
                            ctx.mpBroadcast({
                                type:'player',
                                player:{
                                    id:ctx.mp.playerId,
                                    nick:ctx.myNick,
                                    x:ctx.player.pos.x,
                                    y:ctx.player.pos.y,
                                    z:ctx.player.pos.z,
                                    yaw:ctx.player.yaw||0,
                                    step:0,
                                    skin:ctx.playerSkinConfig||null
                                }
                            });
                        }
                        return;
                    }
                    if(m.type==='count'){
                        if(ctx.mpCount) ctx.mpCount.textContent='Игроков: '+(m.count||1);
                        return;
                    }
                    if(m.type==='leave'){
                        const rec=ctx.mp.remotes.get(m.id);
                        if(rec){ ctx.scene.remove(rec.rig.root); ctx.mp.remotes.delete(m.id); }
                        return;
                    }
                    if(m.type==='chat'){
                        const box = document.getElementById('chat-messages');
                        if(box){
                            const div = document.createElement('div');
                            const nickCol = m.nick === 'EGOISM' ? '#f472b6' : '#7dd3fc';
                            div.innerHTML = `<b style="color:${nickCol}">${(m.nick||'Игрок').replace(/</g,'&lt;')}:</b> ${(m.text||'').replace(/</g,'&lt;')}`;
                            box.appendChild(div);
                            box.scrollTop = box.scrollHeight;
                        }
                        return;
                    }
                    if(m.from===ctx.mp.playerId) return;
                    if(m.type==='spawn'){
                        const e=ctx.ensureRemoteEntity(m.entity);
                        if(e){e.pos.set(m.entity.x,m.entity.y,m.entity.z);}
                        return;
                    }
                    if(m.type==='skin'){
                        const e=ctx.entities.find(x=>x.netId===m.netId);
                        if(e && e.kind==='anime' && m.config){e.config=Object.assign({},m.config);ctx.rebuildAnimeEntity(e);}
                        return;
                    }
                    if(m.type==='lock'){
                        const e=ctx.entities.find(x=>x.netId===m.netId);
                        if(e){
                            e.netCarriedBy=m.carrier||null;
                            if(m.carrier && e.kind==='anime'&&!e._netPose){ctx.setEntitySheepPose(e,true);e._netPose=true;}
                            if(!m.carrier){
                                if(e.kind==='anime'&&e._netPose){ctx.setEntitySheepPose(e,false);e._netPose=false;}
                                e.rig.root.rotation.set(0, e.yaw, 0);
                                if(e.rig && e.rig.updateProportions) e.rig.updateProportions(ctx.animeBustScale, ctx.animeWaistScale, 0, 0);
                                if(ctx.coShakingEntity === e){
                                    ctx.coShakingEntity = null;
                                    ctx.shakeMode = 'none';
                                    if(typeof shakeControls !== 'undefined') shakeControls.classList.add('hidden');
                                    if(typeof shakeMinigameHud !== 'undefined') shakeMinigameHud.classList.add('hidden');
                                }
                            }
                        }
                        return;
                    }
                    if(m.type==='lock-denied') ctx.showToast('Этот персонаж уже занят другим игроком!');
                    if(m.type==='entitiesSync' && Array.isArray(m.entities)){
                        const srvIds = new Set(m.entities.map(d=>d.netId));
                        for(let ei=ctx.entities.length-1; ei>=0; ei--){
                            const le = ctx.entities[ei];
                            if(le && !srvIds.has(le.netId) && le !== ctx.carriedEntity){
                                if(le.rig && le.rig.root) ctx.scene.remove(le.rig.root);
                                ctx.entities.splice(ei, 1);
                            }
                        }
                        m.entities.forEach(d=>{
                            const e=ctx.ensureRemoteEntity(d); if(!e) return;
                            if(typeof d.x==='number') e.pos.set(d.x,d.y,d.z);
                            if(typeof d.yaw==='number') e.yaw=d.yaw;
                        });
                        return;
                    }
                    if(m.type==='entities' && Array.isArray(m.list)){
                        m.list.forEach(d=>{
                            const e=ctx.entities.find(x=>x.netId===d.netId) || (d.kind ? ctx.ensureRemoteEntity(d) : null);
                            if(!e || e===ctx.carriedEntity || e.netCarriedBy || ctx.debugLevitate) return;
                            const baseY = typeof d.y === 'number' ? d.y : e.pos.y;
                            const ty = ctx.getStepSurfaceY
                                ? ctx.getStepSurfaceY(d.x, d.z, baseY, 1.0)
                                : ctx.getSurfaceY(d.x, d.z);
                            const nextY = (ty !== null && ty - baseY <= 1.05 && baseY - ty <= 2.5) ? ty : baseY;
                            e.pos.set(d.x, nextY, d.z);
                            e.yaw=d.yaw;
                            e.isMoving=d.isMoving;
                            e.stepPhase=d.stepPhase;
                            e.rig.root.rotation.y=e.yaw;
                            const sw=e.isMoving ? Math.sin(e.stepPhase)*0.45 : 0;
                            if(e.kind==='sheep'){
                                e.rig.legs[0].rotation.x=sw; e.rig.legs[1].rotation.x=-sw;
                                e.rig.legs[2].rotation.x=-sw; e.rig.legs[3].rotation.x=sw;
                            } else {
                                e.rig.leftLegPivot.rotation.x=sw; e.rig.rightLegPivot.rotation.x=-sw;
                                e.rig.leftArmPivot.rotation.x=-sw*0.5; e.rig.rightArmPivot.rotation.x=sw*0.5;
                            }
                        });
                        return;
                    }
                    if(m.type==='entitypos'){
                        const e=ctx.entities.find(x=>x.netId===m.netId);
                        if(e){
                            e.pos.set(m.x,m.y,m.z);
                            if(typeof m.yaw==='number') e.yaw=m.yaw;
                            if(typeof m.rotX==='number'){
                                e.rig.root.rotation.order='YXZ';
                                e.rig.root.rotation.set(m.rotX, m.rotY, m.rotZ);
                            }
                            if(e.rig && e.rig.updateProportions && typeof m.jiggleWave==='number'){
                                const prevSpread = window._buttSpread;
                                if(typeof m.buttSpread === 'number') window._buttSpread = m.buttSpread;
                                e.rig.updateProportions(m.bustScale||ctx.animeBustScale, m.waistScale||ctx.animeWaistScale, m.jiggleWave, m.waistWave||0);
                                window._buttSpread = prevSpread;
                            }
                            if(e.rig){
                                e.rig._remoteRakActive = !!m.rakActive;
                                if(m.rakActive){
                                    if(typeof ctx.ensureRakFbx === 'function') ctx.ensureRakFbx();
                                    if(window._rakFbxData && window._rakFbxData.mixer){
                                        if(ctx.shakeMode !== 'rak' && typeof m.rakTime === 'number'){
                                            window._rakFbxData.mixer.setTime(m.rakTime);
                                        }
                                        if(typeof e.rig.applyRakPose === 'function') e.rig.applyRakPose();
                                    }
                                }
                            }
                        }
                        return;
                    }
                    if(m.type==='player'){ctx.updateRemotePlayer(m.player);return;}
                    if(m.type==='settings' && m.settings && typeof window.applySharedSettings==='function'){
                        window.applySharedSettings(m.settings);
                        return;
                    }
                    if(m.type==='blockMeta' && m.key){
                        if(m.channel) ctx.blockChannels.set(m.key, m.channel);
                        if(typeof m.dir==='number') ctx.cameraDirs.set(m.key, m.dir);
                        if(typeof m.rot==='number' && ctx.blockRotations){
                            ctx.blockRotations.set(m.key, m.rot);
                            const [bx,by,bz]=m.key.split(',').map(Number);
                            const bt=ctx.worldMap.get(m.key);
                            if(bt){ ctx.removeBlockVisualOnly(bx,by,bz); if(!ctx.addBlockVisual(bx,by,bz,bt)) ctx.worldDirty=true; }
                        }
                        return;
                    }
                    if(m.type==='jukebox' && m.key && typeof ctx.setJukeboxTrack==='function'){
                        ctx.setJukeboxTrack(m.key, m.url || '', false);
                        return;
                    }
                    if(m.type==='world'){
                        if(ctx.offlineBlockChanges) ctx.offlineBlockChanges.set(ctx.keyOf(m.x,m.y,m.z), m.action==='set' ? m.block : null);
                        if(m.action==='set') ctx.originalSetBlockData(m.x,m.y,m.z,m.block);
                        if(m.action==='remove'){
                            ctx.originalRemoveBlockData(m.x,m.y,m.z);
                            if(typeof ctx.revealUndergroundNeighbors==='function') ctx.revealUndergroundNeighbors(m.x,m.y,m.z);
                        }
                        return;
                    }
                    if(m.type==='tntIgnite' && typeof ctx.igniteTnt==='function'){
                        ctx.igniteTnt(m.bx, m.by, m.bz, m.delay || 2000, m.vx || 0, m.vy || 0, m.vz || 0, true);
                        return;
                    }
                    if(m.type==='burgerRocket' && typeof window._spawnBurgerRocket==='function'){
                        window._spawnBurgerRocket({ x: m.x, y: m.y, z: m.z }, { x: m.vx, y: m.vy, z: m.vz }, true);
                        return;
                    }
                    if(m.type==='burgerKill' && m.targetId === ctx.mp.playerId && typeof ctx.killLocalPlayerFromHit==='function'){
                        ctx.killLocalPlayerFromHit();
                        return;
                    }
                    if(m.type==='giveBurger' && m.targetId === ctx.mp.playerId && typeof ctx.awardBurgerLauncher==='function'){
                        ctx.awardBurgerLauncher();
                        return;
                    }
                    if(m.type==='bossStart' && typeof ctx.startBossCutscene==='function'){
                        ctx.startBossCutscene(true, m);
                        return;
                    }
                    if(m.type==='bossSync' && m.boss && typeof ctx.applyServerBossSync==='function'){
                        ctx.applyServerBossSync(m.boss);
                        return;
                    }
                    if(m.type==='bossEvent' && typeof ctx.applyServerBossEvent==='function'){
                        ctx.applyServerBossEvent(m);
                        return;
                    }
                    if(m.type==='bossDmg' && typeof ctx.damageBoss==='function'){
                        ctx.damageBoss(m.amount || 10, true);
                        return;
                    }
                    if(m.type==='sharedSettings' && m.settings){
                        ctx.applySharedBodyAndShakeSettings(m.settings, false);
                        return;
                    }
                    if(m.type==='requestSharedSettings'){
                        ctx.broadcastSharedSettings(true);
                        return;
                    }
                    if(m.type==='confetti'){
                        ctx.spawnConfettiBurst(m.count || 18, new ctx.THREE.Vector3(m.x, m.y, m.z), true, m.yaw);
                        return;
                    }
                    if(m.type==='co-shake'){
                        if(ctx.carriedEntity && ctx.carriedEntity.netId === m.netId){
                            ctx.coShakeActive = !!m.active;
                            ctx.coShakeMode = m.mode || 'none';
                        }
                        return;
                    }
                    if(m.type==='shout'){
                        ctx.shoutBubbleText.textContent = m.text || '';
                        ctx.shoutTimeLeft = 2.4;
                        ctx.shoutBubble.style.display = 'block';
                        ctx.shoutBubble.style.opacity = '1';
                        const e = ctx.entities.find(x => x.netId === m.netId);
                        if(e && e.rig && e.rig.setMouthShouting) e.rig.setMouthShouting(true);
                        return;
                    }
                    if(m.type==='chat'){
                        const box = document.getElementById('chat-messages');
                        if(box){
                            const div = document.createElement('div');
                            const nickCol = m.nick === 'EGOISM' ? '#f472b6' : '#7dd3fc';
                            div.innerHTML = `<b style="color:${nickCol}">${(m.nick||'Игрок').replace(/</g,'&lt;')}:</b> ${(m.text||'').replace(/</g,'&lt;')}`;
                            box.appendChild(div);
                            box.scrollTop = box.scrollHeight;
                        }
                        return;
                    }
                    if(m.type==='sound' && m.url){
                        const d = Math.hypot(ctx.player.pos.x - (m.x||0), ctx.player.pos.y - (m.y||0), ctx.player.pos.z - (m.z||0));
                        if(d < 14){
                            ctx.playAudioAt(m.url, Math.max(0.05, 0.7 * (1 - d / 14)), false);
                        }
                        return;
                    }
                }
                ctx.updateRemotePlayer = function updateRemotePlayer(data){
                    if(!data || data.id===ctx.mp.playerId) return;
                    let rec=ctx.mp.remotes.get(data.id);
                    if(!rec){
                        const cfg=Object.assign({},data.skin||ctx.PRESETS.bald_man);
                        const rig=ctx.buildHumanoidRig(cfg,{isPlayer:true});
                        ctx.scene.add(rig.root);
                        let nickSprite = null;
                        if(typeof ctx.THREE.Sprite === 'function' && typeof ctx.THREE.SpriteMaterial === 'function'){
                            const c = document.createElement('canvas'); c.width = 256; c.height = 64;
                            const c2d = c.getContext('2d');
                            c2d.fillStyle = 'rgba(15,23,42,0.75)'; c2d.fillRect(0, 12, 256, 40);
                            c2d.fillStyle = '#ffffff'; c2d.font = 'bold 26px Inter, sans-serif'; c2d.textAlign = 'center';
                            c2d.fillText(data.nick || 'Игрок', 128, 42);
                            const tex = new ctx.THREE.CanvasTexture(c);
                            nickSprite = new ctx.THREE.Sprite(new ctx.THREE.SpriteMaterial({ map: tex, transparent: true }));
                            nickSprite.position.set(0, 2.35, 0);
                            nickSprite.scale.set(1.4, 0.35, 1);
                            rig.root.add(nickSprite);
                        }
                        rec={rig,data,nickSprite,lastNick:data.nick}; ctx.mp.remotes.set(data.id,rec);
                    }
                    if(rec.nickSprite && data.nick && data.nick !== rec.lastNick){
                        rec.lastNick = data.nick;
                        const c = document.createElement('canvas'); c.width = 256; c.height = 64;
                        const c2d = c.getContext('2d');
                        c2d.fillStyle = 'rgba(15,23,42,0.75)'; c2d.fillRect(0, 12, 256, 40);
                        c2d.fillStyle = '#ffffff'; c2d.font = 'bold 26px Inter, sans-serif'; c2d.textAlign = 'center';
                        c2d.fillText(data.nick, 128, 42);
                        rec.nickSprite.material.map = new ctx.THREE.CanvasTexture(c);
                        rec.nickSprite.material.needsUpdate = true;
                    }
                    if(data.skin && JSON.stringify(rec.data.skin)!==JSON.stringify(data.skin)){
                        ctx.scene.remove(rec.rig.root);
                        rec.rig=ctx.buildHumanoidRig(Object.assign({},data.skin),{isPlayer:true});
                        if(rec.nickSprite) rec.rig.root.add(rec.nickSprite);
                        ctx.scene.add(rec.rig.root);
                    }
                    rec.data=data;
                    if(!rec.targetPos) rec.targetPos = new ctx.THREE.Vector3(data.x, data.y, data.z);
                    else rec.targetPos.set(data.x, data.y, data.z);
                    rec.targetYaw = data.yaw + Math.PI;
                    if(rec.rig.root.position.distanceTo(rec.targetPos) > 4) rec.rig.root.position.copy(rec.targetPos);
                    const swing=Math.sin(data.step||0)*0.45;
                    if(!data.emote){
                        rec.rig.leftLegPivot.rotation.x=swing;
                        rec.rig.rightLegPivot.rotation.x=-swing;
                        if(rec.rig.leftKneePivot) rec.rig.leftKneePivot.rotation.x=Math.max(0.04, Math.max(0, -swing)*0.85);
                        if(rec.rig.rightKneePivot) rec.rig.rightKneePivot.rotation.x=Math.max(0.04, Math.max(0, swing)*0.85);
                        if(rec.rig.leftElbowPivot) rec.rig.leftElbowPivot.rotation.x=-0.14-Math.max(0, swing*0.45)*0.55;
                        if(rec.rig.rightElbowPivot) rec.rig.rightElbowPivot.rotation.x=-0.14-Math.max(0, -swing*0.45)*0.55;
                    }
                    if(typeof ctx.syncHeldWeaponOnRig === 'function') ctx.syncHeldWeaponOnRig(rec.rig, data.heldItem || null);
                    if(rec.rig.thirdArmPivot){
                        rec.rig.thirdArmPivot.visible = !ctx.safeMode;
                        if(typeof data.thirdArmAngle==='number') rec.rig.thirdArmPivot.rotation.x = data.thirdArmAngle;
                        if(typeof data.thirdArmScaleZ==='number') rec.rig.thirdArmPivot.scale.z = data.thirdArmScaleZ;
                        if(typeof data.thirdArmY==='number') rec.rig.thirdArmPivot.position.y = 0.08 + data.thirdArmY;
                        if(typeof data.thirdArmLen==='number' && rec.rig.thirdArmMesh && rec.rig.thirdArmTip){
                            const len = Math.max(0.4, data.thirdArmLen);
                            const meshLen = (typeof data.thirdArmMeshLen === 'number') ? Math.max(0.22, data.thirdArmMeshLen) : len;
                            rec.rig.thirdArmMesh.scale.set(1, typeof data.thirdArmMeshLen === 'number' ? meshLen : 1, typeof data.thirdArmMeshLen === 'number' ? 1 : len);
                            rec.rig.thirdArmMesh.position.set(0, 0, 0.28 * meshLen);
                            rec.rig.thirdArmTip.position.set(0, 0, 0.56 * meshLen);
                            if(typeof data.thirdArmTipVisible === 'boolean') rec.rig.thirdArmTip.visible = data.thirdArmTipVisible;
                        }
                    }
                    if(data.stroking && !ctx.safeMode){
                        rec.rig.leftArmPivot.scale.y = 1;
                        rec.rig.leftArmPivot.rotation.x = -swing*0.45-0.15;
                        ctx.poseRightArmToThirdArm(rec.rig, typeof data.strokePos === 'number' ? data.strokePos : 0.5);
                    } else if(data.carrying){
                        const targetGirl = data.carriedNetId ? ctx.entities.find(x => x.netId === data.carriedNetId) : null;
                        if(data.shakeMode === 'fb' && targetGirl && targetGirl.rig && targetGirl.rig.leftArmPivot && targetGirl.rig.rightArmPivot){
                            targetGirl.rig.leftArmPivot.rotation.set(0.61, 0, -0.18);
                            targetGirl.rig.rightArmPivot.rotation.set(0.61, 0, 0.18);
                            const lh = new ctx.THREE.Vector3(0, -0.45, 0).applyMatrix4(targetGirl.rig.leftArmPivot.matrixWorld);
                            const rh = new ctx.THREE.Vector3(0, -0.45, 0).applyMatrix4(targetGirl.rig.rightArmPivot.matrixWorld);
                            const ls = new ctx.THREE.Vector3(); rec.rig.leftArmPivot.getWorldPosition(ls);
                            const rs = new ctx.THREE.Vector3(); rec.rig.rightArmPivot.getWorldPosition(rs);
                            rec.rig.leftArmPivot.lookAt(lh);
                            rec.rig.leftArmPivot.rotateX(-Math.PI * 0.5);
                            rec.rig.leftArmPivot.scale.y = Math.min(3.5, Math.max(0.5, ls.distanceTo(lh) / 0.50));
                            rec.rig.rightArmPivot.lookAt(rh);
                            rec.rig.rightArmPivot.rotateX(-Math.PI * 0.5);
                            rec.rig.rightArmPivot.scale.y = Math.min(3.5, Math.max(0.5, rs.distanceTo(rh) / 0.50));
                        } else if((data.shakeMode === 'ud2' || data.shakeMode === 'rak') && targetGirl && targetGirl.rig && targetGirl.rig.leftButt && targetGirl.rig.rightButt){
                            const lb = new ctx.THREE.Vector3(); targetGirl.rig.leftButt.getWorldPosition(lb);
                            const rb = new ctx.THREE.Vector3(); targetGirl.rig.rightButt.getWorldPosition(rb);
                            let tgtLeft = rb, tgtRight = lb;
                            if(data.shakeMode === 'rak' && rec.rig.leftArmPivot.parent){
                                const pParent = rec.rig.leftArmPivot.parent;
                                const lLoc = pParent.worldToLocal(lb.clone());
                                const rLoc = pParent.worldToLocal(rb.clone());
                                tgtLeft = lLoc.x >= rLoc.x ? lb : rb;
                                tgtRight = lLoc.x >= rLoc.x ? rb : lb;
                            }
                            const ls = new ctx.THREE.Vector3(); rec.rig.leftArmPivot.getWorldPosition(ls);
                            const rs = new ctx.THREE.Vector3(); rec.rig.rightArmPivot.getWorldPosition(rs);
                            rec.rig.leftArmPivot.lookAt(tgtLeft);
                            rec.rig.leftArmPivot.rotateX(-Math.PI * 0.5);
                            rec.rig.leftArmPivot.scale.y = Math.min(3.5, Math.max(0.5, ls.distanceTo(tgtLeft) / 0.50));
                            rec.rig.rightArmPivot.lookAt(tgtRight);
                            rec.rig.rightArmPivot.rotateX(-Math.PI * 0.5);
                            rec.rig.rightArmPivot.scale.y = Math.min(3.5, Math.max(0.5, rs.distanceTo(tgtRight) / 0.50));
                        } else {
                            rec.rig.leftArmPivot.scale.y = 1;
                            rec.rig.rightArmPivot.scale.y = 1;
                            const armShake = data.shaking ? Math.sin(data.shakePhase || 0) * 0.12 : 0;
                            rec.rig.leftArmPivot.rotation.set(-0.78 + armShake, 0, 0);
                            rec.rig.rightArmPivot.rotation.set(-0.78 + armShake, 0, 0);
                        }
                    } else if(!data.emote) {
                        rec.rig.leftArmPivot.scale.y = 1;
                        rec.rig.rightArmPivot.scale.y = 1;
                        rec.rig.leftArmPivot.rotation.x=-swing*0.45-0.15;
                        rec.rig.rightArmPivot.rotation.x=swing*0.45;
                    }
                }
                ctx.mpConnect = function mpConnect(){
                    if(ctx.mp.reconnectTimer){clearTimeout(ctx.mp.reconnectTimer);ctx.mp.reconnectTimer=null;}
                    if(ctx.mp.connectTimeout){clearTimeout(ctx.mp.connectTimeout);ctx.mp.connectTimeout=null;}
                    if(window._pingTimer){clearInterval(window._pingTimer);window._pingTimer=null;}
                    if(ctx.mp.remotes && ctx.mp.remotes.size){
                        ctx.mp.remotes.forEach((rec)=>{ if(rec && rec.rig && rec.rig.root && ctx.scene) ctx.scene.remove(rec.rig.root); });
                        ctx.mp.remotes.clear();
                    }
                    if(window._pilaksasaWs){try{window._pilaksasaWs.onclose=null;window._pilaksasaWs.onerror=null;window._pilaksasaWs.close();}catch(e){}}
                    if(ctx.mp.ws){try{ctx.mp.ws.onclose=null;ctx.mp.ws.onerror=null;ctx.mp.ws.close();}catch(e){}}
                    const wsUrl=(location.protocol==='https:'?'wss://':'ws://')+(location.host||'185.72.147.37:6767');
                    const scheduleReconnect = (label) => {
                        ctx.mp.connected = false;
                        if(ctx.mp.connectTimeout){clearTimeout(ctx.mp.connectTimeout);ctx.mp.connectTimeout=null;}
                        ctx.mpSetStatus(label || 'Переподключение...');
                        if(!ctx.mp.reconnectTimer){
                            ctx.mp.reconnectTimer = setTimeout(() => {
                                ctx.mp.reconnectTimer = null;
                                ctx.mpConnect();
                            }, 2000);
                        }
                    };
                    ctx.mpSetStatus('Подключение...');
                    let ws;
                    try{
                        ws = new WebSocket(wsUrl);
                    }catch(e){
                        if (window.gameLog) window.gameLog('error', 'Ошибка создания WebSocket; повтор через 2с', { url: wsUrl, error: String(e) });
                        scheduleReconnect('Ошибка подключения — повтор...');
                        return;
                    }
                    window._pilaksasaWs = ws;
                    ctx.mp.ws=ws;
                    ctx.mp.connectTimeout = setTimeout(() => {
                        if(ws.readyState !== WebSocket.OPEN){
                            if (window.gameLog) window.gameLog('warn', 'Таймаут подключения к серверу; повторная попытка...');
                            try{ ws.onclose = null; ws.onerror = null; ws.close(); }catch(_){}
                            scheduleReconnect('Таймаут — повтор...');
                        }
                    }, 5000);
                    ws.onopen=()=>{
                        if(ctx.mp.connectTimeout){clearTimeout(ctx.mp.connectTimeout);ctx.mp.connectTimeout=null;}
                        ctx.mp.connected=true;
                        if (window.gameLog) window.gameLog('info', 'Подключено к серверу', { url: wsUrl, playerId: ctx.mp.playerId });
                        if(window._pingTimer) clearInterval(window._pingTimer);
                        window._pingTimer = setInterval(()=>{ if(ctx.mp.connected) ctx.mpBroadcast({type:'ping',t:Date.now()}); }, 5000);
                    };
                    ws.onmessage=(ev)=>{ try{ ctx.applyMpMessage(JSON.parse(ev.data)); }catch(e){ if (window.gameLog) window.gameLog('error', 'Не удалось обработать сообщение сервера', { error: String(e), sample: String(ev.data).slice(0, 300) }); } };
                    ws.onclose=()=>{
                        if (window.gameLog) window.gameLog('warn', 'Связь с сервером закрыта; повторное подключение через 2 секунды');
                        if(window._pilaksasaWs===ws) window._pilaksasaWs=null;
                        scheduleReconnect('Отключено — переподключение...');
                    };
                    ws.onerror=()=>{
                        if (window.gameLog) window.gameLog('error', 'Ошибка WebSocket; повторное подключение через 2 секунды', { url: wsUrl, readyState: ws.readyState });
                        scheduleReconnect('Ошибка сервера — повтор...');
                    };
                }
                ctx.mpReconnectBtn=document.getElementById('mp-reconnect');
                ctx.mpNickInput = document.getElementById('mp-nick');
                const menuNickEl = document.getElementById('menu-nick-input');
                let savedNick = '';
                try { savedNick = (localStorage.getItem('pilaksasa_nick_v1') || '').trim(); } catch (_) {}
                ctx.myNick = savedNick || ('PLAYER_' + Math.floor(100 + Math.random() * 900));
                try { localStorage.setItem('pilaksasa_nick_v1', ctx.myNick); } catch (_) {}
                if (menuNickEl) menuNickEl.value = ctx.myNick;
                if (ctx.mpNickInput) {
                    ctx.mpNickInput.value = ctx.myNick;
                    ctx.mpNickInput.addEventListener('change', () => {
                        const wanted = (ctx.mpNickInput.value || '').trim() || ctx.myNick;
                        let taken = false;
                        ctx.mp.remotes.forEach((r) => { if (r.data && r.data.nick === wanted) taken = true; });
                        if (taken) {
                            ctx.showToast('Такой ник уже занят!');
                            ctx.mpNickInput.value = ctx.myNick;
                        } else {
                            ctx.myNick = wanted;
                            if (menuNickEl) menuNickEl.value = wanted;
                            try { localStorage.setItem('pilaksasa_nick_v1', wanted); } catch (_) {}
                        }
                    });
                }
                ctx.chatInput = document.getElementById('chat-input');
                ctx.chatSend = document.getElementById('chat-send');
                ctx.isNetMemeChat = (text) => {
                    const raw = String(text || '').toLowerCase().trim();
                    if (!raw) return false;
                    // Нормализуем похожие латинские буквы (HeT / HET / нeт / no)
                    const normRu = raw
                        .replace(/h/g, 'н')
                        .replace(/e/g, 'е')
                        .replace(/t/g, 'т')
                        .replace(/n/g, 'н')
                        .replace(/o/g, 'о');
                    const wordPattern = /(^|[\s.,!?;:()"'`-])(нет|no)($|[\s.,!?;:()"'`-])/i;
                    return wordPattern.test(raw) || wordPattern.test(normRu);
                };
                ctx.sendChatMsg = () => {
                    if (ctx.chatInput && ctx.chatInput.value.trim()) {
                        const raw = ctx.chatInput.value.trim();
                        if (raw.startsWith(';')) {
                            const parts = raw.slice(1).trim().split(/\s+/);
                            const cmd = (parts[0] || '').toLowerCase();
                            if (cmd === 'fly') {
                                window._flyMode = !window._flyMode;
                                ctx.player.vel.y = 0;
                                ctx.showToast(window._flyMode ? '🕊️ Полёт включён (Space — вверх, Shift — вниз)' : '🕊️ Полёт выключен');
                            } else if (cmd === 'spawn') {
                                ctx.player.pos.set(0, 5, 0);
                                ctx.player.vel.set(0, 0, 0);
                                ctx.showToast('🏠 Телепорт на спавн');
                            } else if (cmd === 'restart') {
                                location.reload();
                            } else if (cmd === 'tp') {
                                if (parts.length >= 4 && !isNaN(Number(parts[1]))) {
                                    ctx.player.pos.set(Number(parts[1]), Number(parts[2]), Number(parts[3]));
                                    ctx.player.vel.set(0, 0, 0);
                                    ctx.showToast(`✨ ТП в ${parts[1]}, ${parts[2]}, ${parts[3]}`);
                                } else if (parts[1]) {
                                    const targetNick = parts.slice(1).join(' ').toLowerCase();
                                    let found = null;
                                    ctx.mp.remotes.forEach((r) => {
                                        if (r.data && (r.data.nick || '').toLowerCase() === targetNick) found = r.data;
                                    });
                                    if (found) {
                                        ctx.player.pos.set(found.x, found.y + 0.5, found.z);
                                        ctx.player.vel.set(0, 0, 0);
                                        ctx.showToast(`✨ ТП к ${found.nick}`);
                                    } else {
                                        ctx.showToast('❌ Игрок не найден');
                                    }
                                }
                            } else if (cmd === 'seed') {
                                const s = typeof ctx.getWorldSeed === 'function' ? ctx.getWorldSeed() : (ctx.worldSeed || window._activeWorldSeed || 1337);
                                ctx.showToast(`🌱 Сид мира: ${s}`);
                                const box = document.getElementById('chat-messages');
                                if (box) {
                                    const line = document.createElement('div');
                                    line.textContent = `🌱 Сид мира: ${s}`;
                                    line.style.color = '#86efac';
                                    box.appendChild(line);
                                    box.scrollTop = box.scrollHeight;
                                }
                            } else if (cmd === 'locate') {
                                const filter = parts.slice(1).join(' ').toLowerCase();
                                const px = ctx.player?.pos?.x || 0;
                                const pz = ctx.player?.pos?.z || 0;
                                const list = typeof ctx.locateNearestDungeons === 'function'
                                    ? ctx.locateNearestDungeons(px, pz, filter)
                                    : [];
                                const box = document.getElementById('chat-messages');
                                if (list.length === 0) {
                                    ctx.showToast('❌ Данжи не найдены');
                                    if (box) {
                                        const line = document.createElement('div');
                                        line.textContent = '📍 [LOCATE] Данжи по такому фильтру не найдены.';
                                        line.style.color = '#fbbf24';
                                        box.appendChild(line);
                                        box.scrollTop = box.scrollHeight;
                                    }
                                } else {
                                    ctx.showToast(`📍 ${list[0].name}: ${list[0].x}, ${list[0].y}, ${list[0].z} (${list[0].dist}м)`);
                                    if (box) {
                                        list.forEach((s) => {
                                            const line = document.createElement('div');
                                            line.textContent = `📍 ${s.name}: ;tp ${s.x} ${s.y} ${s.z} (${s.dist}м)`;
                                            line.style.color = '#fde047';
                                            box.appendChild(line);
                                        });
                                        box.scrollTop = box.scrollHeight;
                                    }
                                }
                            } else if (cmd === 'giveburger') {
                                const arg = (parts[1] || 'me').trim().toLowerCase();
                                if (arg === 'me' || !parts[1]) {
                                    if (typeof ctx.awardBurgerLauncher === 'function') ctx.awardBurgerLauncher();
                                } else {
                                    const targetNick = parts.slice(1).join(' ').toLowerCase();
                                    let foundId = null;
                                    ctx.mp.remotes.forEach((r, pid) => {
                                        if (r.data && (r.data.nick || '').toLowerCase() === targetNick) foundId = pid;
                                    });
                                    if (foundId) {
                                        ctx.mpBroadcast({ type: 'giveBurger', targetId: foundId });
                                        ctx.showToast(`🍔 Выдан Бургеромёт игроку ${parts.slice(1).join(' ')}`);
                                    } else {
                                        ctx.showToast('❌ Игрок не найден');
                                    }
                                }
                            } else {
                                ctx.showToast('Команды: ;fly | ;spawn | ;restart | ;tp <ник|x y z> | ;giveburger me');
                            }
                            ctx.chatInput.value = '';
                            ctx.chatInput.blur();
                            return;
                        }
                        ctx.mpBroadcast({ type: 'chat', nick: ctx.myNick, text: raw });
                        if (typeof ctx.tryStartBossByChat === 'function') {
                            ctx.tryStartBossByChat(raw);
                        }
                        if (ctx.isNetMemeChat(raw) && typeof window.triggerNetMemeVideo === 'function') {
                            if ((!ctx.mp || !ctx.mp.connected) && typeof window.appendEgoismChatMsg === 'function') {
                                window.appendEgoismChatMsg();
                            }
                            window.triggerNetMemeVideo();
                        }
                        ctx.chatInput.value = '';
                        ctx.chatInput.blur();
                    }
                };
                if (ctx.chatInput) {
                    ctx.chatInput.addEventListener('keydown', (e) => {
                        if (e.key === 'Enter') ctx.sendChatMsg();
                    });
                }
                if (ctx.chatSend) ctx.chatSend.onclick = ctx.sendChatMsg;
                ctx.joyBase = document.getElementById('touch-joystick');
                ctx.joyKnob = document.getElementById('touch-joystick-knob');
                if (ctx.joyBase && ctx.joyKnob && ('ontouchstart' in window || navigator.maxTouchPoints > 0)) {
                    ctx.joyBase.style.display = 'block';
                    const dpad = document.getElementById('touch-dpad') || document.getElementById('mobile-dpad');
                    if (dpad) dpad.style.display = 'none';
                    let joyTouchId = null;
                    window.__joyAnalog = { x: 0, y: 0 };
                    ctx.joyKnob.style.willChange = 'transform';
                    const updateJoy = (cx, cy) => {
                        const r = ctx.joyBase.getBoundingClientRect();
                        const dx = cx - (r.left + r.width / 2);
                        const dy = cy - (r.top + r.height / 2);
                        const maxR = Math.max(18, r.width / 2 - 18);
                        const rawDist = Math.hypot(dx, dy);
                        const dist = Math.min(maxR, rawDist);
                        const ang = Math.atan2(dy, dx);
                        const kx = Math.cos(ang) * dist;
                        const ky = Math.sin(ang) * dist;
                        ctx.joyKnob.style.transform = `translate3d(${kx}px, ${ky}px, 0)`;
                        const norm = rawDist / maxR;
                        const deadzone = 0.15;
                        if (norm < deadzone) {
                            window.__joyAnalog.x = 0;
                            window.__joyAnalog.y = 0;
                            ctx.moveState.forward = ctx.moveState.backward = ctx.moveState.left = ctx.moveState.right = false;
                        } else {
                            const clamped = Math.min(1, (norm - deadzone) / (1 - deadzone));
                            const curved = clamped * (0.45 + 0.55 * clamped);
                            window.__joyAnalog.x = Math.cos(ang) * curved;
                            window.__joyAnalog.y = Math.sin(ang) * curved;
                            ctx.moveState.forward = window.__joyAnalog.y < -0.18;
                            ctx.moveState.backward = window.__joyAnalog.y > 0.18;
                            ctx.moveState.left = window.__joyAnalog.x < -0.18;
                            ctx.moveState.right = window.__joyAnalog.x > 0.18;
                        }
                    };
                    ctx.joyBase.addEventListener('touchstart', (e) => {
                        if (joyTouchId === null && e.changedTouches[0]) {
                            joyTouchId = e.changedTouches[0].identifier;
                            updateJoy(e.changedTouches[0].clientX, e.changedTouches[0].clientY);
                        }
                    }, { passive: true });
                    ctx.joyBase.addEventListener('touchmove', (e) => {
                        for (const t of e.changedTouches) {
                            if (t.identifier === joyTouchId) updateJoy(t.clientX, t.clientY);
                        }
                    }, { passive: true });
                    const resetJoy = (e) => {
                        for (const t of e.changedTouches) {
                            if (t.identifier === joyTouchId) {
                                joyTouchId = null;
                                ctx.joyKnob.style.transform = 'translate3d(0px, 0px, 0)';
                                window.__joyAnalog.x = 0;
                                window.__joyAnalog.y = 0;
                                ctx.moveState.forward = ctx.moveState.backward = ctx.moveState.left = ctx.moveState.right = false;
                            }
                        }
                    };
                    ctx.joyBase.addEventListener('touchend', resetJoy);
                    ctx.joyBase.addEventListener('touchcancel', resetJoy);

                    // Дабл-клик по экрану — поставить блок; удержание — быстрый кружок ломания
                    const breakRing = document.getElementById('touch-break-ring');
                    let canvasTouchId = null, touchStartX = 0, touchStartY = 0, touchMoved = false, lastTapTime = 0;
                    let holdTimer = null, breakAnim = null;
                    const stopBreakRing = () => {
                        clearTimeout(holdTimer); clearInterval(breakAnim);
                        holdTimer = null; breakAnim = null;
                        if (breakRing) breakRing.style.display = 'none';
                    };
                    ctx.renderer.domElement.addEventListener('touchstart', (e) => {
                        if (e.changedTouches.length !== 1 || ctx.isEditorOpen) return;
                        const t = e.changedTouches[0];
                        canvasTouchId = t.identifier;
                        touchStartX = t.clientX; touchStartY = t.clientY; touchMoved = false;
                        holdTimer = setTimeout(() => {
                            if (touchMoved || !breakRing) return;
                            let prog = 0;
                            breakRing.style.left = t.clientX + 'px';
                            breakRing.style.top = t.clientY + 'px';
                            breakRing.style.display = 'block';
                            breakAnim = setInterval(() => {
                                prog += 25;
                                breakRing.style.transform = `translate(-50%,-50%) rotate(${prog * 3.6}deg) scale(${0.8 + prog * 0.004})`;
                                if (prog >= 100) {
                                    stopBreakRing();
                                    if (typeof breakBlockAction === 'function') breakBlockAction();
                                    else document.getElementById('btn-break')?.click();
                                }
                            }, 70);
                        }, 260);
                    }, { passive: true });
                    ctx.renderer.domElement.addEventListener('touchmove', (e) => {
                        for (const t of e.changedTouches) {
                            if (t.identifier === canvasTouchId && Math.hypot(t.clientX - touchStartX, t.clientY - touchStartY) > 12) {
                                touchMoved = true;
                                stopBreakRing();
                            }
                        }
                    }, { passive: true });
                    ctx.renderer.domElement.addEventListener('touchend', (e) => {
                        for (const t of e.changedTouches) {
                            if (t.identifier === canvasTouchId) {
                                if (!touchMoved && holdTimer && !breakAnim) {
                                    const nowTap = performance.now();
                                    if (nowTap - lastTapTime < 320) {
                                        lastTapTime = 0;
                                        if (typeof placeBlockAction === 'function') placeBlockAction();
                                        else document.getElementById('btn-place')?.click();
                                    } else {
                                        lastTapTime = nowTap;
                                    }
                                }
                                canvasTouchId = null;
                                stopBreakRing();
                            }
                        }
                    }, { passive: true });
                }
                ['btn-open-girls', 'btn-open-editor', 'btn-open-settings', 'btn-quick-clear-snow'].forEach((id) => {
                    const el = document.getElementById(id);
                    if (el) el.addEventListener('click', () => {
                        const po = document.getElementById('pause-overlay');
                        if (po) po.style.display = 'none';
                    });
                });
                window.applySharedSettings = (s) => {
                    if (!s) return;
                    if (typeof s.animeBustScale === 'number') ctx.animeBustScale = s.animeBustScale;
                    if (typeof s.animeWaistScale === 'number') ctx.animeWaistScale = s.animeWaistScale;
                    if (typeof s.animeButtScale === 'number') ctx.animeButtScale = s.animeButtScale;
                    if (typeof s.animeButtX === 'number') ctx.animeButtX = s.animeButtX;
                    if (typeof s.animeButtY === 'number') ctx.animeButtY = s.animeButtY;
                    if (typeof s.animeButtZ === 'number') ctx.animeButtZ = s.animeButtZ;
                    if (typeof s.animeBustJiggleMult === 'number') ctx.animeBustJiggleMult = s.animeBustJiggleMult;
                    if (typeof s.animeButtJiggleMult === 'number') ctx.animeButtJiggleMult = s.animeButtJiggleMult;
                    if (typeof s.heldGirlScale === 'number') ctx.heldGirlScale = s.heldGirlScale;
                    if (typeof s.shakeSpeedMult === 'number') ctx.shakeSpeedMult = s.shakeSpeedMult;
                    if (typeof s.thirdArmOffsetY === 'number') ctx.thirdArmOffsetY = s.thirdArmOffsetY;
                    if (typeof s.thirdArmLength === 'number') ctx.thirdArmLength = s.thirdArmLength;
                    if (typeof s.thirdArmUdAngleDeg === 'number') ctx.thirdArmUdAngleDeg = s.thirdArmUdAngleDeg;
                    ctx.registeredFemaleMeshes.forEach((r) => r.updateProportions(ctx.animeBustScale, ctx.animeWaistScale, 0, 0, ctx.animeButtScale));
                    if (ctx.playerSkinConfig.silhouette === 'female' && ctx.playerRig) ctx.playerRig.updateProportions(ctx.animeBustScale, ctx.animeWaistScale, 0, 0, ctx.animeButtScale);
                    if (typeof ctx.applyThirdArmSettings === 'function') ctx.applyThirdArmSettings();
                };
                ctx.syncSettingsToServer = () => {
                    if (ctx.mp && ctx.mp.connected) {
                        ctx.mpBroadcast({
                            type: 'settings',
                            settings: { animeBustScale: ctx.animeBustScale, animeWaistScale: ctx.animeWaistScale, animeButtScale: ctx.animeButtScale, animeButtX: ctx.animeButtX, animeButtY: ctx.animeButtY, animeButtZ: ctx.animeButtZ, animeBustJiggleMult: ctx.animeBustJiggleMult, animeButtJiggleMult: ctx.animeButtJiggleMult, heldGirlScale: ctx.heldGirlScale, shakeSpeedMult: ctx.shakeSpeedMult, thirdArmOffsetY: ctx.thirdArmOffsetY, thirdArmLength: ctx.thirdArmLength, thirdArmUdAngleDeg: ctx.thirdArmUdAngleDeg }
                        });
                    }
                };
                ctx.settingsModalEl = document.getElementById('settings-modal');
                if (ctx.settingsModalEl) {
                    ctx.settingsModalEl.addEventListener('input', ctx.syncSettingsToServer);
                }
                window.addEventListener('keyup', (e) => {
                    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') window._shiftHeld = false;
                });
                if (ctx.mpReconnectBtn) ctx.mpReconnectBtn.onclick = ctx.mpConnect;
                ctx.applyAllButtProps = () => {
                    ctx.registeredFemaleMeshes.forEach((r) => r.updateProportions(ctx.animeBustScale, ctx.animeWaistScale, 0, 0, ctx.animeButtScale));
                    if (typeof ctx.entities !== 'undefined' && Array.isArray(ctx.entities)) {
                        ctx.entities.forEach((ent) => {
                            if (ent && ent.rig && typeof ent.rig.updateProportions === 'function') {
                                ent.rig.updateProportions(ctx.animeBustScale, ctx.animeWaistScale, 0, 0, ctx.animeButtScale);
                            }
                        });
                    }
                    if (ctx.playerSkinConfig.silhouette === 'female') ctx.playerRig.updateProportions(ctx.animeBustScale, ctx.animeWaistScale, 0, 0, ctx.animeButtScale);
                    if (typeof ctx.mp !== 'undefined' && ctx.mp.remotes) {
                        ctx.mp.remotes.forEach((rec) => {
                            if (rec.rig && rec.rig.isFemale && rec.rig.updateProportions) {
                                rec.rig.updateProportions(ctx.animeBustScale, ctx.animeWaistScale, 0, 0, ctx.animeButtScale);
                            }
                        });
                    }
                    if (typeof ctx.carriedEntity !== 'undefined' && ctx.carriedEntity && ctx.carriedEntity.rig && ctx.carriedEntity.rig.updateProportions) {
                        ctx.carriedEntity.rig.updateProportions(ctx.animeBustScale, ctx.animeWaistScale, 0, 0, ctx.animeButtScale);
                    }
                };
                ctx.bindButtSlider = (id, valId, setter, syncShared = false) => {
                    const el = document.getElementById(id);
                    if (!el) return;
                    el.addEventListener('input', (e) => {
                        const v = parseFloat(e.target.value);
                        setter(v);
                        const lbl = document.getElementById(valId);
                        if (lbl) lbl.textContent = v.toFixed(2);
                        ctx.applyAllButtProps();
                        if (syncShared) ctx.broadcastSharedSettings();
                    });
                };
                ctx.bindButtSlider('slider-anime-bust-x', 'val-anime-bust-x', (v) => { ctx.animeBustX = v; }, true);
                ctx.bindButtSlider('slider-anime-bust-y', 'val-anime-bust-y', (v) => { ctx.animeBustY = v; }, true);
                ctx.bindButtSlider('slider-anime-bust-z', 'val-anime-bust-z', (v) => { ctx.animeBustZ = v; }, true);
                ctx.bindButtSlider('slider-anime-butt', 'val-anime-butt', (v) => { ctx.animeButtScale = v; }, true);
                ctx.bindButtSlider('slider-anime-butt-x', 'val-anime-butt-x', (v) => { window._buttSlidersTouched = true; ctx.animeButtX = v; }, true);
                ctx.bindButtSlider('slider-anime-butt-y', 'val-anime-butt-y', (v) => { window._buttSlidersTouched = true; ctx.animeButtY = v; }, true);
                ctx.bindButtSlider('slider-anime-butt-z', 'val-anime-butt-z', (v) => { window._buttSlidersTouched = true; ctx.animeButtZ = v; }, true);
                ctx.bindButtSlider('slider-bust-jiggle', 'val-bust-jiggle', (v) => { ctx.animeBustJiggleMult = v; }, true);
                ctx.bindButtSlider('slider-butt-jiggle', 'val-butt-jiggle', (v) => { ctx.animeButtJiggleMult = v; }, true);
                ctx.selBustDeform = document.getElementById('select-bust-deform');
                if (ctx.selBustDeform) ctx.selBustDeform.addEventListener('change', (e) => { ctx.animeBustDeformMode = e.target.value; ctx.applyAllButtProps(); });
                ctx.selButtDeform = document.getElementById('select-butt-deform');
                if (ctx.selButtDeform) ctx.selButtDeform.addEventListener('change', (e) => { ctx.animeButtDeformMode = e.target.value; ctx.applyAllButtProps(); });
                ctx.bindButtSlider('slider-butt-def-trigger', 'val-butt-def-trigger', (v) => { ctx.buttDeformTrigger = v; });
                ctx.bindButtSlider('slider-butt-def-strength', 'val-butt-def-strength', (v) => { ctx.buttDeformStrength = v; });
                ctx.bindButtSlider('slider-butt-def-radius', 'val-butt-def-radius', (v) => { ctx.buttDeformRadius = v; });
                ctx.bindButtSlider('slider-butt-def-wrap', 'val-butt-def-wrap', (v) => { ctx.buttDeformWrap = v; });
                ctx.bindButtSlider('slider-ud-trig-y', 'val-ud-trig-y', (v) => { ctx.udTriggerOffY = v; });
                ctx.bindButtSlider('slider-ud-trig-z', 'val-ud-trig-z', (v) => { ctx.udTriggerOffZ = v; });
                ctx.bindButtSlider('slider-ud-trig-r', 'val-ud-trig-r', (v) => { ctx.udTriggerRadius = v; });
                ctx.bindButtSlider('slider-ud-trig-ang', 'val-ud-trig-ang', (v) => {
                    ctx.udTriggerAngleDeg = v;
                    const l = document.getElementById('val-ud-trig-ang');
                    if (l) l.textContent = Math.round(v) + '°';
                });
                ctx.chkUdTrigVis = document.getElementById('chk-ud-trig-vis');
                if (ctx.chkUdTrigVis) ctx.chkUdTrigVis.addEventListener('change', (e) => { ctx.udTriggerVisible = !!e.target.checked; });
                ctx.bindButtSlider('slider-debug-lift', 'val-debug-lift', (v) => { ctx.debugLiftY = v; });
                ctx.bindButtSlider('slider-debug-spin', 'val-debug-spin', (v) => { ctx.debugSpinSpeed = v; });
                ctx.bindButtSlider('slider-debug-rz', 'val-debug-rz', (v) => { ctx.debugRotZ = v; document.getElementById('val-debug-rz').textContent = Math.round(v) + '°'; });
                ctx.bindButtSlider('slider-debug-rx', 'val-debug-rx', (v) => { ctx.debugRotX = v; document.getElementById('val-debug-rx').textContent = Math.round(v) + '°'; });
                ctx.bindButtSlider('slider-debug-ry', 'val-debug-ry', (v) => { ctx.debugRotY = v; document.getElementById('val-debug-ry').textContent = Math.round(v) + '°'; });
                ctx.bindButtSlider('slider-held-girl-scale', 'val-held-girl-scale', (v) => { ctx.heldGirlScale = v; document.getElementById('val-held-girl-scale').textContent = v.toFixed(2) + 'x'; });
                ctx.chkAutoJump = document.getElementById('chk-auto-jump');
                if (ctx.chkAutoJump) ctx.chkAutoJump.onchange = (e) => { ctx.autoJump = !!e.target.checked; };
                ctx.btnDebugLev = document.getElementById('btn-debug-levitate');
                if (ctx.btnDebugLev) {
                    ctx.btnDebugLev.onclick = () => {
                        ctx.debugLevitate = !ctx.debugLevitate;
                        ctx.btnDebugLev.textContent = ctx.debugLevitate ? '✅ Дебаг: Зафиксированы в воздухе (L)' : '🛠️ Дебаг: Поднять и зафиксировать (L)';
                        ctx.showToast(ctx.debugLevitate ? '🛸 Дебаг (L): девочки зафиксированы в воздухе' : '🛸 Дебаг (L): выключен');
                    };
                }
                ctx.sliderArmUdAngle = document.getElementById('slider-arm-ud-angle');
                if (ctx.sliderArmUdAngle) {
                    ctx.sliderArmUdAngle.addEventListener('input', (e) => {
                        ctx.thirdArmUdAngleDeg = parseFloat(e.target.value);
                        const lbl = document.getElementById('val-arm-ud-angle');
                        if (lbl) lbl.textContent = `${Math.round(ctx.thirdArmUdAngleDeg)}°`;
                    });
                }
                window.mpConnect = ctx.mpConnect;
                // Assign deterministic IDs to the preloaded world entities.
                ctx.entities.forEach((e,i)=>{if(!e.netId)e.netId='entity-'+i;});
                // Wrap carry logic with a server-mediated exclusive lock.
                ctx.originalToggleCarryEntity=ctx.toggleCarryEntity;
                ctx.toggleCarryEntity=function(){
                    if (ctx.boss && ctx.boss.pos) {
                        const bDist = Math.hypot(ctx.boss.pos.x - ctx.player.pos.x, ctx.boss.pos.z - ctx.player.pos.z);
                        if (ctx.boss.state === 'roam' && bDist < 7.0) {
                            if (typeof ctx.startBossCutscene === 'function') ctx.startBossCutscene(false);
                            return;
                        }
                        if (ctx.boss.state === 'fight' && typeof ctx.bossPlayerMelee === 'function') {
                            ctx.bossPlayerMelee(10, false);
                            return;
                        }
                    }
                    if(ctx.climaxState.active && ctx.carriedEntity){
                        ctx.showToast('⏳ Подождите окончания эффекта!');
                        return;
                    }
                    if(ctx.coShakingEntity){
                        ctx.mpBroadcast({type:'co-shake',netId:ctx.coShakingEntity.netId,active:false,mode:'none'});
                        ctx.coShakingEntity=null;
                        ctx.shakeMode='none';
                        if(typeof shakeControls!=='undefined') shakeControls.classList.add('hidden');
                        if(typeof shakeMinigameHud!=='undefined') shakeMinigameHud.classList.add('hidden');
                        ctx.showToast('🤝 Отпустили с другой стороны');
                        return;
                    }
                    if(ctx.mp.connected && !ctx.carriedEntity){
                        let best=null,dist=4.4;ctx.entities.forEach(e=>{const d=e.pos.distanceTo(ctx.player.pos);if(d<dist){dist=d;best=e;}});
                        if(!best){ctx.showToast('Подойдите ближе к персонажу!');return;}
                        if(best.netCarriedBy){
                            ctx.coShakingEntity=best;
                            if(typeof shakeControls!=='undefined') shakeControls.classList.remove('hidden');
                            if(typeof shakeMinigameHud!=='undefined') shakeMinigameHud.classList.remove('hidden');
                            ctx.mpBroadcast({type:'co-shake',netId:best.netId,active:true,mode:ctx.shakeMode});
                            ctx.showToast('🤝 Взяли с другой стороны! Ходить нельзя, жмите тряску!');
                            return;
                        }
                        ctx.mpBroadcast({type:'grab',netId:best.netId});best.netCarriedBy=ctx.mp.playerId;
                    } else if(ctx.mp.connected && ctx.carriedEntity){
                        ctx.mpBroadcast({type:'drop',netId:ctx.carriedEntity.netId});ctx.carriedEntity.netCarriedBy=null;
                        ctx.coShakeActive=false; ctx.coShakeMode='none';
                    }
                    ctx.originalToggleCarryEntity();
                    if(ctx.mp.connected && ctx.carriedEntity) ctx.carriedEntity.netCarriedBy=ctx.mp.playerId;
                };
                ctx.offlineBlockChanges = new Map();
                ctx.originalSetBlockData=ctx.setBlockData;
                ctx.originalRemoveBlockData=ctx.removeBlockData;
                ctx.setBlockData=function(x,y,z,type){ctx.originalSetBlockData(x,y,z,type);ctx.offlineBlockChanges.set(ctx.keyOf(x,y,z),type);if(ctx.mp.connected)ctx.mpBroadcast({type:'world',action:'set',x,y,z,block:type});};
                ctx.revealUndergroundNeighbors = function (x, y, z) {
                    [[0,-1,0],[0,1,0],[1,0,0],[-1,0,0],[0,0,1],[0,0,-1]].forEach(([dx, dy, dz]) => {
                        const nx = x + dx, ny = y + dy, nz = z + dz;
                        const nk = ctx.keyOf(nx, ny, nz);
                        if (ny >= -27 && ny < ctx.getTerrainHeight(nx, nz) && !ctx.worldMap.has(nk) && !ctx.offlineBlockChanges.has(nk)) {
                            const bt = ny === -27 ? 'bedrock' : (ny >= ctx.getTerrainHeight(nx, nz) - 1 ? 'dirt' : 'stone');
                            ctx.originalSetBlockData(nx, ny, nz, bt);
                        }
                    });
                };
                ctx.removeBlockData=function(x,y,z){
                    const prevType = ctx.worldMap.get(ctx.keyOf(x, y, z));
                    console.warn(`[BREAK] Ломаем блок (${x}, ${y}, ${z}) тип: ${prevType}, worldMap.size: ${ctx.worldMap.size}`);
                    ctx.offlineBlockChanges.set(ctx.keyOf(x,y,z),null);
                    ctx.revealUndergroundNeighbors(x, y, z);
                    ctx.originalRemoveBlockData(x,y,z);
                    if(ctx.mp.connected)ctx.mpBroadcast({type:'world',action:'remove',x,y,z});
                };

                window.unloadGameEngine = () => {
                    if (ctx.activeAnimFrameId) {
                        cancelAnimationFrame(ctx.activeAnimFrameId);
                        ctx.activeAnimFrameId = null;
                    }
                    try {
                        if (ctx.jukeboxes) {
                            ctx.jukeboxes.forEach((jb) => { if (jb && jb.audio) { try { jb.audio.pause(); jb.audio.src = ''; } catch (e) {} } });
                            ctx.jukeboxes.clear();
                        }
                        if (ctx.mp && ctx.mp.reconnectTimer) {
                            clearTimeout(ctx.mp.reconnectTimer);
                            ctx.mp.reconnectTimer = null;
                        }
                        if (window._pingTimer) {
                            clearInterval(window._pingTimer);
                            window._pingTimer = null;
                        }
                        if (ctx.mp && ctx.mp.remotes) {
                            ctx.mp.remotes.forEach((rec) => {
                                if (rec && rec.rig && rec.rig.root && ctx.scene) ctx.scene.remove(rec.rig.root);
                            });
                            ctx.mp.remotes.clear();
                        }
                        if (typeof ctx.mp !== 'undefined' && ctx.mp.ws) {
                            ctx.mp.ws.onclose = null;
                            ctx.mp.ws.close();
                            ctx.mp.ws = null;
                            ctx.mp.connected = false;
                        }
                    } catch (e) {}
                    ctx.worldMap.clear();
                    ctx.chunkBlockIndex.clear();
                    ctx.generatedChunks.clear();
                    if (ctx.protectedStructureCols) ctx.protectedStructureCols.clear();
                    if (ctx.blockRotations) ctx.blockRotations.clear();
                    ctx.chunkLoadQueue.length = 0;
                    ctx.queuedChunks.clear();
                    ctx.lastPlayerChunkKey = '';
                    ctx.worldReady = false;
                    ctx.entities.length = 0;
                    ctx.registeredFemaleMeshes.length = 0;
                    if (ctx.scene) {
                        ctx.scene.children.forEach((child) => {
                            if (child && child.isInstancedMesh && typeof child.dispose === 'function') child.dispose();
                        });
                        while (ctx.scene.children.length > 0) ctx.scene.remove(ctx.scene.children[0]);
                    }
                    if (ctx.renderer && ctx.renderer.dispose) ctx.renderer.dispose();
                    window._gameBooted = false;
                };
                window.resetOfflineWorld = () => {
                    ctx.worldSeed = window._activeWorldSeed || ctx.worldSeed || 1337;
                    if (ctx.placedStructures) ctx.placedStructures.length = 0;
                    if (ctx.burgerKingSpawns) ctx.burgerKingSpawns.length = 0;
                    ctx.worldMap.clear();
                    ctx.chunkBlockIndex.clear();
                    ctx.generatedChunks.clear();
                    if (ctx.protectedStructureCols) ctx.protectedStructureCols.clear();
                    if (ctx.blockRotations) ctx.blockRotations.clear();
                    ctx.chunkLoadQueue.length = 0;
                    ctx.queuedChunks.clear();
                    ctx.lastPlayerChunkKey = '';
                    ctx.worldReady = false;
                    Object.keys(ctx.instancedGroups).forEach((type) => { ctx.removeInstancedMesh(ctx.instancedGroups[type]); delete ctx.instancedGroups[type]; });
                    ctx.chunkInstanceGroups.forEach((chunk) => chunk.meshes.forEach(ctx.removeInstancedMesh));
                    ctx.chunkInstanceGroups.clear();
                    ctx.blockInstanceMap.clear();
                    ctx.dynamicBlockMeshes.forEach((mesh) => ctx.scene.remove(mesh));
                    ctx.dynamicBlockMeshes.clear();
                    if (window._mergedMonitors) window._mergedMonitors.forEach((mesh) => ctx.scene.remove(mesh));
                    ctx.offlineBlockChanges.clear();
                    ctx.player.pos.set(0, 4.5, 0);
                    ctx.player.vel.set(0, 0, 0);
                    ctx.player.yaw = 0;
                    ctx.player.pitch = 0;
                    ctx.ensureChunksAround(0, 0);
                    ctx.worldDirty = true;
                };
                window.exportOfflineWorldState = () => ({
                    playerPos: [ctx.player.pos.x, ctx.player.pos.y, ctx.player.pos.z],
                    playerYaw: ctx.player.yaw,
                    herbBackpack: { herb: ctx.herbBackpack.herb, powder: ctx.herbBackpack.powder },
                    changes: Array.from(ctx.offlineBlockChanges.entries()),
                    rotations: ctx.blockRotations ? Array.from(ctx.blockRotations.entries()) : []
                });
                window.importOfflineWorldState = (wData) => {
                    if (!wData) return;
                    if (typeof wData.seed === 'number' && wData.seed > 0) {
                        window._activeWorldSeed = wData.seed;
                        ctx.worldSeed = wData.seed;
                    }
                    window.resetOfflineWorld();
                    if (wData.herbBackpack) {
                        ctx.herbBackpack.herb = Math.max(0, wData.herbBackpack.herb | 0);
                        ctx.herbBackpack.powder = Math.max(0, wData.herbBackpack.powder | 0);
                        ctx.updateHerbBackpack();
                    }
                    if (Array.isArray(wData.rotations) && ctx.blockRotations) {
                        wData.rotations.forEach(([k, r]) => ctx.blockRotations.set(k, r));
                    }
                    if (Array.isArray(wData.changes)) {
                        wData.changes.forEach(([k, v]) => {
                            ctx.offlineBlockChanges.set(k, v);
                            if (v === null) {
                                const [x, y, z] = k.split(',').map(Number);
                                ctx.worldMap.delete(k);
                                ctx.unindexWorldBlock(x, y, z);
                            } else {
                                const [x, y, z] = k.split(',').map(Number);
                                ctx.indexWorldBlock(x, y, z, v);
                            }
                        });
                        // Восстанавливаем подземные стены/пол (-1..-27) вокруг взорванных или выкопанных ям
                        wData.changes.forEach(([k, v]) => {
                            if (v !== null) return;
                            const [x, y, z] = k.split(',').map(Number);
                            [[0,-1,0],[0,1,0],[1,0,0],[-1,0,0],[0,0,1],[0,0,-1]].forEach(([dx, dy, dz]) => {
                                const nx = x + dx, ny = y + dy, nz = z + dz;
                                const nk = ctx.keyOf(nx, ny, nz);
                                if (ny >= -27 && ny < ctx.getTerrainHeight(nx, nz) && !ctx.worldMap.has(nk) && !ctx.offlineBlockChanges.has(nk)) {
                                    const bt = ny === -27 ? 'bedrock' : (ny >= ctx.getTerrainHeight(nx, nz) - 1 ? 'dirt' : 'stone');
                                    ctx.indexWorldBlock(nx, ny, nz, bt);
                                }
                            });
                        });
                        ctx.worldDirty = true;
                    }
                    if (Array.isArray(wData.playerPos) && wData.playerPos.length === 3) {
                        ctx.player.pos.set(wData.playerPos[0], wData.playerPos[1], wData.playerPos[2]);
                        ctx.ensureChunksAround(wData.playerPos[0], wData.playerPos[2]);
                    }
                    if (typeof wData.playerYaw === 'number') {
                        ctx.player.yaw = wData.playerYaw;
                    }
                };
    }
}
