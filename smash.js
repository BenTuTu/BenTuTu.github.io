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

  function scoreboard() {
    for (const [name, value] of Object.entries({round: ball + '/10', points: score, combo, best})) {
      game.querySelector('#' + name).textContent = value
    }
  }

  function updatePower() {
    power.disabled = phase !== 'incoming' || charge < 2 || armed
    power.textContent = armed ? '已锁定' : charge === 2 ? '⚡ 杀球 S' : '杀球 ' + charge + '/2'
  }

  function arm() {
    if (power.disabled || progressAt(performance.now()) > smashTime) return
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
    phase = 'incoming'
    started = performance.now()
    strike.textContent = '挥拍'
    tip.textContent = charge === 2 ? '金环亮起，球到金环前点杀球或按 S，跳杀得 20 分。' : '球头进绿环时点击球场或按空格。连续接到两球解锁杀球。'
    updatePower()
    scoreboard()
  }

  function finish() {
    phase = 'finished'
    best = Math.max(best, score)
    try { localStorage.setItem(recordKey, String(best)) } catch {}
    scoreboard()
    tip.textContent = '本局 ' + score + ' 分，完美击球 ' + perfect + ' 次。'
    strike.textContent = '再来一局'
  }

  function progressAt(now) {
    return Math.max(0, (now - started) / (1660 - ball * 65))
  }

  function position(progress) {
    return {
      left: span * (.5 + opponentLane + (lane - opponentLane) * progress),
      top: 135 - 294 * progress + 529 * progress ** 2,
      angle: Math.atan2(1058 * progress - 294, (lane - opponentLane) * span),
      scale: .38 + .62 * progress
    }
  }

  function distance(point) {
    return Math.hypot(point.left - span * (.5 + lane), point.top - 370)
  }

  function judge(point, now, jump = false) {
    smashing = jump
    armed = false
    impact = point
    const error = distance(point)
    award = jump ? 20 : error <= 32 ? 10 : error <= 70 ? 5 : 0
    charge = jump || !award ? 0 : Math.min(2, charge + 1)
    destination = award ? (opponentLane < -.06 ? .035 : -.16) : opponentLane
    message = jump ? '跳杀  +20' : award === 10 ? '完美  +10' : award ? '接到  +5' : point.top < 370 ? '太早了' : '晚了一点'
    combo = award ? combo + 1 : 0
    if (award === 10) perfect++
    score += award
    if (award) hitSound(false, jump)
    scoreboard()
    tip.textContent = message
    phase = 'return'
    updatePower()
    started = now
    strike.textContent = award ? '好球！' : '漏接'
  }

  function swing() {
    const now = performance.now()
    if (armed) return
    if (phase === 'incoming') judge(position(progressAt(now)), now)
    else if (phase === 'ready' || phase === 'finished') {
      enableAudio()
      ball = 1
      score = combo = perfect = lane = previousLane = destination = opponentLane = 0
      scoreboard()
      started = now
      phase = 'windup'
      charge = 0
      smashing = false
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
    paint.fillStyle = '#106656'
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
    const jersey = near ? mint : '#ff855d'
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
    const middle = span / 2
    const target = middle + span * lane
    const progress = progressAt(now)
    if (armed && progress >= smashTime) judge(position(smashTime), now, true)
    let point = position(progress)
    if (phase === 'incoming' && !power.disabled && progress > smashTime) {
      power.disabled = true
      tip.textContent = '改用普通挥拍，接住这球可保留杀球能量。'
    }
    if (phase === 'incoming' && point.top > 440) judge(point, now)
    const elapsed = (now - started) / 1000
    const returning = phase === 'return'
    const incoming = phase === 'incoming'
    const travel = returning ? clamp(elapsed / (smashing ? .47 : .94)) : 0
    const active = incoming && distance(point) <= 70
    const run = incoming ? ease(progress / .63) : 1
    const chase = ease(travel / .82)
    const farLane = opponentLane + (destination - opponentLane) * chase
    const nearLane = previousLane + (lane - previousLane) * run
    const farReach = returning ? ease((travel-.67)/.33)
      : incoming ? 1-ease(elapsed/.32) : phase === 'windup' ? ease(elapsed/.64) : 0
    stadium()
    athlete(false, middle + span*farLane + 118*.72,
      destination === opponentLane ? 0 : Math.sin(chase*4*PI),
      farReach, incoming ? Math.sin(clamp(elapsed/.42)*PI) : 0, -89/.72)
    net()
    paint.save()
    paint.translate(target,370)
    paint.fillStyle = active ? '#79ffae66' : '#00261977'
    for (const radius of [70,32]) {
      paint.beginPath()
      paint.arc(0,0,radius,0,tau)
      paint.fill()
      paint.strokeStyle = active ? '#fff' : mint
      paint.lineWidth = radius === 70 ? 5 : 2
      paint.stroke()
    }
    paint.restore()
    const high = position(smashTime)
    if (incoming && charge === 2 && progress <= smashTime) {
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
      previousLane === lane ? 0 : Math.sin(run*4*PI),
      reach, returning ? Math.sin(clamp(elapsed/.42)*PI) : 0, contact.top-463+jump, jump)

    let label = '十球挑战'
    if (returning) {
      point = {...impact}
      if (award) {
        const across = middle + destination*span - impact.left
        point.left += across*travel
        const arc = smashing ? 18 : 113
        point.top += (135-impact.top)*travel - arc*Math.sin(travel*PI)
        point.angle = Math.atan2(135-impact.top-arc*PI*Math.cos(travel*PI),across)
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
    else if (phase === 'finished') label = score + ' 分  ·  完美 ' + perfect + ' 次'
    else {
      if (phase === 'windup') label = '对手发球'
      point = {left:middle,top:135,angle:-1.1,scale:.45}
    }
    if (phase !== 'finished') bird(point)
    paint.font = 'bold 30px sans-serif'
    paint.textAlign = 'center'
    paint.fillStyle = armed || !power.disabled || (returning && smashing) ? gold : returning && !award ? '#ffb295' : mint
    paint.fillText(label,middle,49)
    if (phase === 'windup' && elapsed >= .64) {
      ball = 0
      serve()
    }
    if (returning && travel >= 1) ball === 10 ? finish() : serve()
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
    phase = 'ready'
    charge = 0
    armed = smashing = false
    updatePower()
    started = performance.now()
    lane = previousLane = opponentLane = destination = score = combo = 0
    ball = 1
    tip.textContent = instructions
    strike.textContent = '开始挑战'
    scoreboard()
    game.showModal()
    fit()
    render()
  }
  window.addEventListener('resize', () => { if (game.open) fit() })
  game.querySelector('#exitGame').onclick = () => game.close()
  game.onclose = () => {
    cancelAnimationFrame(request)
    if (audio) audio.suspend().catch(() => {})
  }
  game.onkeydown = event => {
    if (event.code === 'KeyS' && !event.repeat) arm()
    if (event.code === 'Space') {
      event.preventDefault()
      if (!event.repeat) swing()
    }
  }
  court.onpointerdown = swing
  power.onclick = arm
  strike.onclick = swing
})()
