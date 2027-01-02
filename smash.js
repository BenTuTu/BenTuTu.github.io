(() => {
  const game = document.querySelector('#match')
  const court = game.querySelector('#court')
  const paint = court.getContext('2d')
  const strike = game.querySelector('#strike')
  const sound = game.querySelector('#sound')
  let audio, output, impactNoise
  let audible = true
  try { audible = localStorage.getItem('smash-muted') !== 'yes' } catch {}

  function syncSound() {
    sound.textContent = audible ? '音效开' : '音效关'
    sound.setAttribute('aria-pressed', String(audible))
    if (output) output.gain.value = audible ? 1 : 0
  }

  function enableAudio() {
    if (!audible || !window.AudioContext) return
    try {
      if (!audio) {
        audio = new AudioContext({latencyHint:'interactive'})
        output = audio.createGain()
        output.connect(audio.destination)
        impactNoise = audio.createBuffer(1, Math.ceil(audio.sampleRate * .08), audio.sampleRate)
        const samples = impactNoise.getChannelData(0)
        for (let index = 0; index < samples.length; index++) samples[index] = Math.random()*2-1
      }
      if (audio.state !== 'running') audio.resume().catch(() => {})
    } catch { audio = null }
  }

  function hitSound(far, jump = false) {
    if (!audible || audio?.state !== 'running') return
    const start = audio.currentTime
    const level = far ? .35 : jump ? .95 : .62
    const pitch = (far ? .95 : jump ? 1.1 : 1) * (.97 + Math.random()*.06)
    function envelope(strength, duration) {
      const gain = audio.createGain()
      gain.gain.setValueAtTime(0, start)
      gain.gain.linearRampToValueAtTime(strength*level, start+.001)
      gain.gain.exponentialRampToValueAtTime(.0001, start+duration)
      gain.connect(output)
      return gain
    }
    const snap = audio.createBufferSource()
    snap.buffer = impactNoise
    const filter = audio.createBiquadFilter()
    filter.type = 'bandpass'
    filter.frequency.value = far ? 2100 : jump ? 4300 : 3200
    snap.connect(filter).connect(envelope(.95, jump ? .08 : .052))
    snap.start(start)
    for (const [frequency, strength, duration] of [[310,.33,.052],[1090,.28,.14],[1780,.15,.092],[2790,.1,.065]]) {
      const string = audio.createOscillator()
      string.frequency.setValueAtTime(frequency*pitch*1.14, start)
      string.frequency.exponentialRampToValueAtTime(frequency*pitch, start+.012)
      string.connect(envelope(strength, jump ? duration*1.45 : duration))
      string.start(start)
      string.stop(start+duration*1.5)
    }
  }

  syncSound()
  sound.onclick = () => {
    audible = !audible
    syncSound()
    enableAudio()
    try { localStorage.setItem('smash-muted', audible ? 'no' : 'yes') } catch {}
  }
  const power = game.querySelector('#power')
  const gold = '#ffd070'
  const smashTime = .79
  let charge = 0, armed = false, smashing = false
  const tip = game.querySelector('#tip')
  const instructions = tip.textContent
  const mint = '#68ffb5'
  const recordKey = 'smash-best'
  let span, phase, started, request, lane, ball, score, combo, perfect, best = 0
  let impact, award, message
  let opponentLane, destination, previousLane
  const clamp = value => Math.max(0, Math.min(1, value))
  const ease = value => (1 - Math.cos(PI * clamp(value))) / 2
  try { best = Number(localStorage.getItem(recordKey)) || 0 } catch {}

  const stages = [
    ['十球挑战',instructions,'#106656','#ff855d'],
    ['初出茅庐','10 球接住 6 球过关。自动跑位，球头进绿环时点击或按空格。接住 8 / 10 球获二星 / 三星。','#106656','#ff855d'],
    ['步伐大师','15 球接住 10 球过关。用 ← ↓ → 选左中右，再按空格击球。接住 12 / 15 球获二星 / 三星。','#225990','#ffd456'],
    ['攻防转换','先得 11 分。进圈时按 W 高远或 A 吊球，交替调动对手得分。净胜 4 / 8 分获二星 / 三星。','#514479','#fa8dd3'],
    ['极限防守','坚守 60 秒，最多漏 5 球。完美防守让下一球减速，三连击解锁反击。漏球 ≤ 3 / 0 获二星 / 三星。','#803b33','#ffbc54'],
    ['巅峰对决','方向键选位，W 高远、A 吊球、S 跳杀。21 分制，领先 2 分或先到 30 获胜。净胜 5 / 10 分获二星 / 三星。','#15476a','#ffdb77'],
    ['自由模式','每局先到 15 分，三局两胜。自动跑位，四种技能无需蓄力。金环前按 S 跳杀，绿环内按 W、A 或 D。','#155773','#ffad76']
  ]
  const freeStage = 6
  const sliceShot = game.querySelector('#sliceShot')
  let free, setsWon, setsLost, setScores
  const levels = game.querySelector('#levels')
  const next = game.querySelector('#next')
  const stamina = game.querySelector('#stamina')
  const moves = [...game.querySelectorAll('[data-move]')]
  const clearShot = game.querySelector('#clearShot')
  const dropShot = game.querySelector('#dropShot')
  const records = stages.map((_, index) => {
    try { return JSON.parse(localStorage.getItem('smash-stage-' + index)) || {} } catch { return {} }
  })
  let stage, manual, duel, player, side, returns, faults, mine, rival, previousShot, shot
  let deadline, duration, result, pace, slowed, winner, lastFrame
  let energy, rescue, rally, feint
  const unlocked = index => index === freeStage || index <= 1 || !!records[index-1].stars
  const preferred = () => stages.findLastIndex((_, index) => index !== freeStage && unlocked(index))
  const required = () => stage === 4 ? 3 : 2
  const aligned = () => !manual || Math.abs(player-lane) < .07
  const playing = () => ['windup','incoming','return'].includes(phase)

  function menu() {
    levels.replaceChildren()
    for (const index of [freeStage,1,2,3,4,5,0]) {
      const button = document.createElement('button')
      button.disabled = !unlocked(index)
      button.setAttribute('aria-current', String(index === stage))
      button.textContent = index === freeStage ? '自由' : index ? '0' + index : '经典'
      const stars = document.createElement('small')
      stars.textContent = index === freeStage ? '15 分' : button.disabled ? '未解锁' : index ? '★'.repeat(records[index].stars || 0).padEnd(3,'☆') : '10 球'
      button.append(stars)
      button.onclick = () => { if (stage !== index) select(index) }
      levels.append(button)
    }
  }

  function move(value) {
    side = value
    moves.forEach(button => button.classList.toggle('selected', Number(button.dataset.move) === side))
  }

  function reset() {
    move(0)
    energy = 100
    rescue = !free && stage >= 3
    if (phase !== 'interval') {
      setsWon = setsLost = 0
      setScores = []
    }
    rally = 0
    feint = false
    stamina.hidden = !manual
    stamina.firstElementChild.style.width = '100%'
    winner = slowed = armed = smashing = false
    result = previousShot = shot = pace = ''
    deadline = player = returns = faults = mine = rival = charge = perfect = 0
    lane = previousLane = opponentLane = destination = score = combo = 0
    duration = 1500
    ball = 1
    next.hidden = true
  }

  function select(index) {
    stage = index
    free = stage === freeStage
    manual = stage === 2 || stage === 5
    duel = free || stage === 3 || stage === 5
    phase = 'ready'
    started = performance.now()
    reset()
    menu()
    game.querySelector('#gameTitle').textContent = stages[stage][0]
    tip.textContent = stages[stage][1] + (manual ? ' 回中恢复体力。' : '')
    moves.forEach(button => button.hidden = !manual)
    clearShot.hidden = dropShot.hidden = !duel
    sliceShot.hidden = !free
    power.hidden = stage === 1
    strike.textContent = '开始挑战'
    scoreboard()
    updatePower()
    if (game.open) fit()
  }

  function scoreboard() {
    const remaining = deadline ? Math.max(0,Math.ceil((deadline-performance.now())/1000)) : 60
    const items = duel ? [['我方',mine],['对手',rival]]
      : stage === 4 ? [['倒计时',remaining+'s'],['漏接',faults+'/5']]
      : [['来球',ball+(stage===2?'/15':'/10')],stage ? ['接到',returns] : ['得分',score]]
    if (free) {
      const completed = phase === 'interval' || phase === 'finished'
      const currentSet = setScores.length + (completed ? 0 : 1)
      items.push(['局分',setsWon+'–'+setsLost],['第',currentSet+'局'])
    }
    else items.push(['连击',combo],['最高',stage ? records[stage].best || 0 : best])
    for (const [index,element] of [...game.querySelectorAll('.scores b')].entries()) {
      element.previousSibling.textContent = items[index][0] + ' '
      element.textContent = items[index][1]
    }
  }

  function updatePower() {
    if (free) {
      power.disabled = phase !== 'incoming' || armed
      power.textContent = armed ? '已锁定' : '⚡ 杀球 S'
      return
    }
    power.disabled = stage === 1 || phase !== 'incoming' || charge < required() || armed
    power.textContent = armed ? '已锁定' : charge === required() ? (stage===4?'⚡ 反击 S':'⚡ 杀球 S') : '杀球 ' + charge + '/' + required()
  }

  function arm() {
    if (power.disabled) return
    if (progressAt(performance.now()) > smashTime) {
      if (free) swing('smash')
      return
    }
    armed = true
    tip.textContent = '已锁定来球，自动起跳扣杀！'
    updatePower()
  }

  function serve() {
    hitSound(true)
    smashing = false
    ball++
    previousLane = lane
    opponentLane = destination
    lane = ball === 1 ? 0 : Math.random() * .42 - .17
    if (manual) lane = (Math.floor(Math.random()*3)-1)*.19
    const leader = Math.max(mine,rival)
    pace = ''
    duration = free ? 1540 - Math.min(4,rally)*95 : [1660-ball*65,1850-ball*38,1900-ball*30,1550,1100,1770-32*Math.min(leader,21)][stage]
    if (stage === 4 || (stage === 5 && leader >= 8)) {
      const attack = Math.floor(Math.random()*3)
      pace = ['直线重杀','斜线重杀','劈吊'][attack]
      if (stage === 4) lane = attack === 0 ? opponentLane : opponentLane < 0 ? .21 : -.17
      duration *= attack === 2 ? 1.26 : .83
      if (slowed) duration *= 1.55
      if (stage === 5 && leader >= 15) duration *= .93
    }
    if (feint) duration *= 1.24
    phase = 'incoming'
    started = performance.now()
    strike.textContent = '挥拍'
    const direction = manual ? ['左侧 ←','中路 ↓','右侧 →'][Math.round(lane/.19)+1]+'　' : ''
    tip.textContent = direction + (charge === required() ? '按 S 锁定跳杀，球到金环前完成选位。'
      : duel ? previousShot === 'clear' ? '对手退到后场，进圈按 A 吊球！' : '对手在前场，进圈按 W 打高远球，再用吊球。'
      : stage === 4 ? (slowed ? '完美防守，来球减速！' : '注意快慢变化，进圈挥拍。')
      : '球头进绿环时点击球场或按空格挥拍。')
    if (stage === 5 && leader >= 15) tip.textContent = '决胜阶段，观察落点选位。' + (charge === 2 ? '可按 S 杀球。' : '交替使用高远和吊球。')
    if (free) tip.textContent = previousShot === 'clear' ? '对手退到后场，试试 A 吊球或 D 滑板切对角。'
      : previousShot === 'slice' || previousShot === 'drop' ? '对手压到网前，按 W 打后场。'
      : '金环前按 S 跳杀，绿环内任选 W 高远、A 吊球、D 滑板或 S 杀球。'
    updatePower()
    scoreboard()
  }

  function finish() {
    if (free) {
      if (mine > rival) setsWon++
      else setsLost++
      setScores.push(mine+'–'+rival)
      const complete = setsWon === 2 || setsLost === 2
      phase = complete ? 'finished' : 'interval'
      result = complete ? (setsWon === 2 ? '比赛胜利' : '比赛失利') : (mine > rival ? '本局获胜' : '本局失利')
      tip.textContent = result+' · 局分 '+setsWon+'–'+setsLost+'　'+setScores.join(' / ')
      strike.textContent = complete ? '再打一场' : '下一局'
      scoreboard()
      return
    }
    phase = 'finished'
    if (stage) {
      const margin = mine-rival
      const metric = duel ? margin : stage === 4 ? -faults : returns
      const targets = [[],[6,8,10],[10,12,15],[1,4,8],[-5,-3,0],[1,5,10]][stage]
      const stars = targets.filter(limit => metric >= limit).length
      const record = records[stage]
      record.best = Math.max(record.best || 0,duel ? mine : returns)
      record.stars = Math.max(record.stars || 0,stars)
      try { localStorage.setItem('smash-stage-'+stage,JSON.stringify(record)) } catch {}
      result = stars ? (stage===5?'冠军！':'通关 ')+'★'.repeat(stars) : '再试一次'
      next.hidden = !stars || stage === 5
      menu()
    } else {
      best = Math.max(best, score)
      try { localStorage.setItem(recordKey, String(best)) } catch {}
    }
    scoreboard()
    const reward = ['','解锁跳杀 S','解锁快速扑救，每局自动救球一次','解锁假动作，完美回球可减缓来球','决赛可三连击绝境反击','获得冠军金拍']
    tip.textContent = stage ? (duel ? mine+' : '+rival : '接住 '+returns+' 球，漏接 '+faults+' 球')+' · '+result + (result.includes('★') ? ' · '+reward[stage] : '') : '本局 ' + score + ' 分，完美击球 ' + perfect + ' 次。'
    strike.textContent = '再来一局'
  }

  function progressAt(now) {
    return Math.max(0, (now - started) / duration)
  }

  function position(progress) {
    const loft = pace.endsWith('重杀') ? 99 : pace === '劈吊' ? 348 : 294
    const horizontal = lane - opponentLane
    return {
      left: span * (.5 + opponentLane + horizontal * progress),
      top: 135 + 235*progress - loft*progress*(1-progress),
      angle: Math.atan2(235+loft*(2*progress-1),horizontal*span),
      scale: .38 + .62 * progress
    }
  }

  function distance(point) {
    return Math.hypot(point.left - span * (.5 + lane), point.top - 370)
  }

  function judge(point, now, jump = false) {
    if (free && jump) shot = 'smash'
    smashing = jump || (free && shot === 'smash')
    armed = false
    impact = point
    const error = distance(point)
    award = jump ? 20 : error <= 32 ? 10 : error <= 70 ? 5 : 0
    const misplaced = !aligned()
    if (misplaced) award = 0
    const saved = rescue && !award && error < 110
    if (saved) {
      award = 5
      rescue = false
      player = lane
    }
    if (jump && !free) energy = Math.max(0,energy-22)
    charge = free || jump || !award || stage === 1 ? 0 : Math.min(required(), charge + 1)
    destination = award ? (opponentLane < -.06 ? .035 : -.16) : opponentLane
    message = jump ? '跳杀  +20' : award === 10 ? '完美  +10' : award ? '接到  +5' : point.top < 370 ? '太早了' : '晚了一点'
    if (award) returns++
    else faults++
    slowed = stage === 4 && award === 10
    rally = award ? rally+1 : 0
    feint = stage === 5 && award === 10 && shot === 'drop'
    const counter = stage === 5 && rally >= 3 && award === 10
    winner = duel && award && (jump || counter || rally >= 5 || (previousShot === 'clear' && shot === 'drop') || (previousShot === 'drop' && shot === 'clear'))
    if (free) {
      if (shot === 'slice' && award) destination = lane >= 0 ? -.19 : .09
      const short = kind => kind === 'drop' || kind === 'slice'
      const changeDepth = previousShot === 'clear' && short(shot) || short(previousShot) && shot === 'clear'
      winner = award && (changeDepth || rally >= 5 || (smashing && rally >= 2 && previousShot !== 'smash') || (shot === 'slice' && award === 10 && rally >= 2))
    }
    if (duel) {
      if (winner) mine++
      if (!award) rival++
      previousShot = !award || winner ? '' : shot
      message = winner ? (jump ? '跳杀得分' : '调动得分') : !award ? '对手得分' : shot === 'clear' ? '高远球' : shot === 'drop' ? '网前吊球' : '回球成功'
      if (winner) {
        if (counter) message = '反击得分'
        else if (rally >= 5 && !jump) message = '多拍得分'
        rally = 0
      }
      if (free && award) {
        const name = {smash:jump?'跳杀':'杀球',slice:'滑板切对角',clear:'高远球',drop:'吊球',normal:'回球'}[shot]
        message = name + (winner ? '得分' : ' · 对手接住')
      }
    } else if (stage) message = !award ? message : jump ? '强力反击' : award === 10 ? '完美！' : '接到！'
    if (misplaced) message = '跑错方向'
    if (saved) message = '快速扑救'
    combo = award ? combo + 1 : 0
    if (award === 10) perfect++
    score += award
    if (award) hitSound(false, smashing)
    scoreboard()
    tip.textContent = message
    phase = 'return'
    updatePower()
    started = now
    strike.textContent = award ? '好球！' : '漏接'
  }

  function swing(kind = 'normal') {
    const now = performance.now()
    if (armed) return
    if (phase === 'incoming') {
      shot = kind
      judge(position(progressAt(now)), now)
    }
    else if (phase === 'ready' || phase === 'finished' || phase === 'interval') {
      enableAudio()
      reset()
      scoreboard()
      started = now
      phase = 'windup'
      updatePower()
      strike.textContent = '准备'
    }
  }

  function line(points, color, weight = 2) {
    paint.beginPath()
    for (const point of points) paint.lineTo(...point)
    paint.strokeStyle = color
    paint.lineWidth = weight
    paint.stroke()
  }

  function stadium() {
    const sky = paint.createLinearGradient(0, 0, 0, 500)
    sky.addColorStop(0, '#06111e')
    sky.addColorStop(.48, '#18484c')
    sky.addColorStop(1, '#062326')
    paint.fillStyle = sky
    paint.fillRect(0, 0, span, 500)
    const middle = span / 2
    for (const side of [-1, 1]) {
      paint.shadowColor = mint
      paint.shadowBlur = 16
      line([[middle + side * span * .26, 35], [middle + side * span * .44, 35]], '#c5fff0', 6)
      paint.shadowBlur = 0
    }
    paint.fillStyle = stages[stage][2]
    paint.beginPath()
    for (const point of [[.29,185],[.71,185],[1.19,500],[-.19,500]]) paint.lineTo(point[0]*span, point[1])
    paint.fill()
    const chalk = '#ddfff79c'
    for (const offset of [-.21,-.17,0,.17,.21]) {
      line([[middle + offset * span,185],[middle + offset * span * 3.28,500]],chalk)
    }
    for (const level of [185,218,325,462]) {
      const half = span * (.21 + (level - 185) * .48 / 315)
      line([[middle-half,level],[middle+half,level]],chalk)
    }
  }

  function net() {
    for (let column = span*.09; column < span*.91; column += 9) {
      line([[column,191],[column,251]],'#06162399',1)
    }
    for (let row = 191; row <= 251; row += 9) line([[span*.09,row],[span*.91,row]],'#06162399',1)
    line([[span*.09,262],[span*.09,191],[span*.91,191],[span*.91,262]],'#ccedec',4)
  }

  function oval(left, top, wide, high, color) {
    paint.beginPath()
    paint.ellipse(left, top, wide, high, 0, 0, tau)
    paint.fillStyle = color
    paint.fill()
  }

  function athlete(near, base, stride, reach, follow, contactHeight, jump = 0) {
    const jersey = near ? mint : stages[stage][3]
    const skin = near ? '#d99569' : '#f4b68a'
    const dark = '#09172a'
    const scale = near ? 1 : .72
    const flex = 6 * reach + 4 * Math.abs(stride)
    const lean = 13 * reach
    paint.save()
    paint.translate(base, near ? 463 : 224)
    paint.scale(near ? scale : -scale, scale)
    paint.lineCap = paint.lineJoin = 'round'
    oval(0, 3, 50, 8, '#021d2888')
    paint.translate(0,-jump)
    for (const side of [-1,1]) {
      const foot = side * (32 + 13 * reach + stride * 12)
      const lift = Math.max(0, stride * side * 14)
      line([[side*12,-51+flex],[foot*.84,-31-lift*.4],[foot,-7-lift]], skin, 13)
      line([[foot,-16-lift],[foot,-7-lift]], '#e5f7fa', 13)
      line([[foot-side*3,-5-lift],[foot+side*11,-4-lift]], dark, 13)
      line([[foot-side*4,-3-lift],[foot+side*13,-2-lift]], jersey, 5)
      line([[side*10,-57+flex],[side*20,-40+flex]],dark,23)
    }
    paint.translate(lean,flex)
    line([[-16,-93],[-37,-76-16*reach],[-51-11*reach,-93+stride*8]],skin,11)
    line([[0,-107],[0,-92]],skin,15)
    line([[-19,-91],[-25,-82]],jersey,19)
    paint.fillStyle = jersey
    paint.beginPath()
    paint.moveTo(-24,-96)
    paint.quadraticCurveTo(0,-105,24,-96)
    paint.lineTo(19-lean,-56)
    paint.lineTo(-20-lean,-56)
    paint.fill()
    line([[-17,-88],[-15-lean,-60]],'#071b3638',6)
    paint.fillStyle = dark
    paint.font = '900 20px Arial'
    paint.textAlign = 'center'
    paint.save()
    paint.translate(-lean/2,-70)
    if (!near) paint.scale(-1,1)
    paint.fillText(near ? '01' : '02',0,0)
    paint.restore()
    oval(0,-119,17,21,skin)
    oval(-2,-126,20,near ? 20 : 15,dark)
    oval(7,-138,12,7,dark)
    line([[-19,-128],[17,-132]],jersey,5)
    if (!near) {
      oval(1,-117,15,13,skin)
      for (const side of [-1,1]) oval(5+side*7,-118,2,3,dark)
      line([[3,-111],[8,-111]],'#97482e',1.6)
    }
    const headX = 67 + 51 * reach - 59 * follow - lean
    const headY = -150 + (contactHeight + 150) * reach - 30 * follow - flex
    const angle = Math.atan2(headY+92, headX-19) - .34
    const hand = [headX-64*Math.cos(angle),headY-64*Math.sin(angle)]
    const elbow = [(hand[0]+19)/2+6,(hand[1]-92)/2+16]
    line([[19,-92],elbow,hand],skin,12)
    line([[17,-91],[(19+elbow[0])/2,(-92+elbow[1])/2]],jersey,17)
    paint.save()
    paint.translate(headX,headY)
    paint.rotate(angle+PI/2)
    if (near && records[5].stars) {
      paint.shadowBlur = 9
      paint.shadowColor = gold
    }
    if (racketImage.naturalWidth) paint.drawImage(racketImage,-15,-18,30,90)
    else {
      line([[0,17],[0,70]],'#eee',3)
      oval(0,0,12,18,'#e5fff688')
    }
    paint.restore()
    oval(...hand,7,7,skin)
    paint.restore()
  }

  function bird(point) {
    paint.save()
    paint.translate(point.left, point.top)
    paint.rotate(point.angle)
    paint.scale(point.scale, point.scale)
    paint.shadowColor = '#fff'
    paint.shadowBlur = 8
    for (let index = -3; index <= 3; index++) {
      line([[-6,0],[-52+Math.abs(index)*2,index*6]],'#fff',5)
    }
    paint.shadowBlur = 0
    line([[-23,-8],[-23,8]],mint,4)
    paint.fillStyle = '#fff'
    paint.beginPath()
    paint.arc(0,0,10,0,tau)
    paint.fill()
    line([[-8,-8],[-8,8]],'#152b30',5)
    paint.restore()
  }

  function render() {
    const now = performance.now()
    const delta = Math.min(.05,(now-(lastFrame || now))/1000)
    lastFrame = now
    const movement = side*.19-player
    if (manual && playing()) {
      const step = Math.sign(movement)*Math.min(Math.abs(movement),delta*(energy < 20 ? .49 : .88))
      if (phase === 'incoming') player += step
      energy = Math.min(100,Math.max(0,energy+(side===0 ? 45 : 5)*delta-Math.abs(step)*70))
      stamina.firstElementChild.style.width = energy+'%'
    }
    if (stage === 4 && deadline && playing()) {
      if (now >= deadline) {
        armed = false
        finish()
        updatePower()
      } else game.querySelector('#round').textContent = Math.ceil((deadline-now)/1000)+'s'
    }
    const middle = span / 2
    const target = middle + span * lane
    const progress = progressAt(now)
    if (armed && progress >= smashTime) judge(position(smashTime), now, true)
    let point = position(progress)
    if (!free && phase === 'incoming' && !power.disabled && progress > smashTime) {
      power.disabled = true
      tip.textContent = '改用普通挥拍，接住这球可保留杀球能量。'
    }
    if (phase === 'incoming' && point.top > 440) {
      shot = 'normal'
      judge(point, now)
    }
    const elapsed = (now - started) / 1000
    const returning = phase === 'return'
    const incoming = phase === 'incoming'
    const slicing = free && returning && shot === 'slice' && award
    const travel = returning ? clamp(elapsed / (smashing ? .47 : slicing ? .76 : .94)) : 0
    const active = incoming && aligned() && distance(point) <= 70
    const run = incoming ? ease(progress / .63) : 1
    const chase = slicing ? ease((travel-.24)/.76) : ease(travel / .82)
    const farLane = opponentLane + (destination - opponentLane) * chase
    const nearLane = manual ? player : previousLane + (lane - previousLane) * run
    const farReach = returning ? ease((travel-.67)/.33)
      : incoming ? 1-ease(elapsed/.32) : phase === 'windup' ? ease(elapsed/.64) : 0
    stadium()
    const depth = shot === 'clear' ? -19 : shot === 'drop' || shot === 'slice' ? 21 : 0
    paint.save()
    paint.translate(0,depth*(returning ? chase : incoming ? 1-run : 0))
    athlete(false, middle + span*farLane + 118*.72,
      destination === opponentLane ? 0 : Math.sin(chase*4*PI),
      farReach, incoming ? Math.sin(clamp(elapsed/.42)*PI) : 0, -89/.72)
    paint.restore()
    net()
    paint.save()
    paint.translate(target,370)
    paint.fillStyle = active ? '#79ffae66' : '#00261977'
    for (const radius of [70,32]) {
      paint.beginPath()
      paint.arc(0,0,radius,0,tau)
      paint.fill()
      paint.strokeStyle = active ? '#fff' : aligned() ? mint : '#ffad80'
      paint.lineWidth = radius === 70 ? 5 : 2
      paint.stroke()
    }
    paint.restore()
    const high = position(smashTime)
    if (incoming && (free || charge === required()) && progress <= smashTime) {
      paint.save()
      paint.shadowColor = gold
      paint.shadowBlur = 14
      oval(high.left, high.top, 38, 38, armed ? '#ffb90077' : '#ffb90022')
      paint.strokeStyle = gold
      paint.lineWidth = 4
      paint.stroke()
      paint.restore()
    }
    const launch = armed ? ease((progress-.58)/.21) : 0
    const jump = 83 * (returning && smashing ? 1-ease(elapsed/.36) : launch)
    const reach = returning ? 1-ease(elapsed/.35) : armed ? launch : incoming ? .72*ease((point.top-210)/155) : 0
    const contact = returning && award ? impact : armed ? high : {left:target,top:370}
    athlete(true, middle + span*nearLane - 118 + (contact.left-target)*reach,
      manual ? Math.abs(movement)>.01 ? Math.sin(now/54) : 0 : previousLane === lane ? 0 : Math.sin(run*4*PI),
      reach, returning ? Math.sin(clamp(elapsed/.42)*PI) : 0, contact.top-463+jump, jump)

    let label = stages[stage][0]
    if (returning) {
      point = {...impact}
      if (award) {
        const across = middle + destination*span - impact.left
        const bend = slicing ? -Math.sign(across)*span*.054 : 0
        point.left += across*travel + bend*Math.sin(PI*travel)
        const arc = slicing ? 123 : smashing ? 63 : shot === 'clear' ? 155 : shot === 'drop' ? 114 : 113
        const rise = (winner ? 212 : 135+depth)-impact.top
        point.top += rise*travel - arc*Math.sin(travel*PI)
        point.angle = Math.atan2(rise-arc*PI*Math.cos(travel*PI),across+bend*PI*Math.cos(PI*travel))
        if (slicing) {
          const trail = []
          for (let step = 0; step <= 12; step++) {
            const fraction = Math.max(0,travel-step*.03)
            trail.push([impact.left+across*fraction+bend*Math.sin(PI*fraction),impact.top+rise*fraction-arc*Math.sin(PI*fraction)])
          }
          line(trail,'#7beaffbb',4)
        }
        if (smashing) {
          paint.save()
          paint.shadowBlur = 18
          paint.shadowColor = gold
          line([[impact.left,impact.top],[point.left,point.top]],'#ffc33988',8)
          line([[impact.left,impact.top],[point.left,point.top]],'#fff6bc',3)
          paint.restore()
        }
        point.scale = impact.scale + (.38-impact.scale)*travel
      } else point.top += 560*elapsed
      label = message
    } else if (incoming) label = armed ? '跳杀锁定' : !power.disabled ? '杀球就绪 · S' : active ? '挥拍！' : '准备接球'
    else if (phase === 'finished' || phase === 'interval') label = result || score + ' 分  ·  完美 ' + perfect + ' 次'
    else {
      if (phase === 'windup') label = '对手发球'
      point = {left:middle,top:135,angle:-1.1,scale:.45}
    }
    if (incoming && manual && !aligned() && (stage !== 5 || Math.max(mine,rival)<15)) label = ['← 左侧','↓ 中路','右侧 →'][Math.round(lane/.19)+1]
    else if (incoming && pace && !active && !armed && power.disabled) label = pace
    if (free && incoming && !armed) label = active ? '挥拍！' : '选择击球方式'
    if (phase !== 'finished' && phase !== 'interval') bird(point)
    if (stage === 5 && phase === 'finished' && mine > rival) {
      paint.font = '70px sans-serif'
      paint.textAlign = 'center'
      paint.fillText('🏆',middle,307+6*Math.sin(now/300))
    }
    paint.font = 'bold 30px sans-serif'
    paint.textAlign = 'center'
    paint.fillStyle = armed || !power.disabled || (returning && smashing) ? gold : returning && !award ? '#ffb295' : mint
    paint.fillText(label,middle,49)
    if (phase === 'windup' && elapsed >= .64) {
      ball = 0
      if (stage === 4) deadline = now + 60000
      serve()
    }
    if (returning && travel >= 1) {
      const leader = Math.max(mine,rival)
      const done = free ? leader >= 15 : stage === 5 ? leader === 30 || (leader >= 21 && Math.abs(mine-rival)>=2)
        : stage === 4 ? faults > 5 : stage === 3 ? leader >= 11 : ball >= (stage === 2 ? 15 : 10)
      if (done) finish()
      else serve()
    }
    request = requestAnimationFrame(render)
  }

  function fit() {
    const ratio = Math.min(devicePixelRatio,2)
    court.width = court.clientWidth * ratio
    court.height = court.clientHeight * ratio
    span = court.width / court.height * 500
    const scale = court.height / 500
    paint.setTransform(scale,0,0,scale,0,0)
  }

  document.querySelector('#smash').onclick = () => {
    select(new URLSearchParams(location.search).get('mode') === 'free' ? freeStage : preferred())
    game.showModal()
    fit()
    render()
  }
  window.addEventListener('resize', () => { if (game.open) fit() })
  let hiddenAt
  document.addEventListener('visibilitychange', () => {
    if (!game.open || !playing()) return
    if (document.hidden) hiddenAt = performance.now()
    else if (hiddenAt) {
      const delay = performance.now() - hiddenAt
      started += delay
      if (deadline) deadline += delay
      hiddenAt = 0
    }
  })
  game.querySelector('#exitGame').onclick = () => game.close()
  game.onclose = () => {
    cancelAnimationFrame(request)
    if (audio) audio.suspend().catch(() => {})
  }
  game.onkeydown = event => {
    const direction = ['ArrowLeft','ArrowDown','ArrowRight'].indexOf(event.code)
    if (manual && direction >= 0) {
      event.preventDefault()
      move(direction-1)
    }
    if (duel && !event.repeat && phase === 'incoming') {
      if (event.code === 'KeyW') swing('clear')
      if (event.code === 'KeyA') swing('drop')
      if (free && event.code === 'KeyD') swing('slice')
    }
    if (event.code === 'KeyS' && !event.repeat) arm()
    if (event.code === 'Space') {
      event.preventDefault()
      if (!event.repeat) swing()
    }
  }
  next.onclick = () => select(stage+1)
  moves.forEach(button => button.onclick = () => move(Number(button.dataset.move)))
  clearShot.onclick = () => { if (phase === 'incoming') swing('clear') }
  dropShot.onclick = () => { if (phase === 'incoming') swing('drop') }
  sliceShot.onclick = () => { if (free && phase === 'incoming') swing('slice') }
  court.onpointerdown = () => swing()
  power.onclick = arm
  strike.onclick = () => swing()
})()
