(() => {
  const game = document.querySelector('#match')
  const court = game.querySelector('#court')
  const paint = court.getContext('2d')
  const strike = game.querySelector('#strike')
  const tip = game.querySelector('#tip')
  const instructions = tip.textContent
  const mint = '#68ffb5'
  const recordKey = 'smash-best'
  let span, phase, started, request, lane, ball, score, combo, perfect, best = 0
  let impact, award, message
  try { best = Number(localStorage.getItem(recordKey)) || 0 } catch {}

  function scoreboard() {
    for (const [name, value] of Object.entries({round: ball + '/10', points: score, combo, best})) {
      game.querySelector('#' + name).textContent = value
    }
  }

  function serve() {
    ball++
    lane = ball === 1 ? 0 : Math.random() * .48 - .24
    phase = 'incoming'
    started = performance.now()
    strike.textContent = '挥拍'
    tip.textContent = '等球头进入绿环，点击球场或按空格挥拍。'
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

  function position(now) {
    const progress = Math.max(0, (now - started) / (1660 - ball * 65))
    return {
      left: span * (.5 + lane * progress),
      top: 178 - 430 * progress + 622 * progress ** 2,
      angle: Math.atan2(1244 * progress - 430, lane * span),
      scale: .38 + .62 * progress
    }
  }

  function distance(point) {
    return Math.hypot(point.left - span * (.5 + lane), point.top - 370)
  }

  function judge(point, now) {
    impact = point
    const error = distance(point)
    award = error <= 32 ? 10 : error <= 70 ? 5 : 0
    message = award === 10 ? '完美  +10' : award ? '接到  +5' : point.top < 370 ? '太早了' : '晚了一点'
    combo = award ? combo + 1 : 0
    if (award === 10) perfect++
    score += award
    scoreboard()
    tip.textContent = message
    phase = 'return'
    started = now
    strike.textContent = award ? '好球！' : '漏接'
  }

  function swing() {
    const now = performance.now()
    if (phase === 'incoming') judge(position(now), now)
    else if (phase === 'ready' || phase === 'finished') {
      ball = score = combo = perfect = 0
      serve()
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
    for (let column = span*.09; column < span*.91; column += 9) {
      line([[column,191],[column,251]],'#06162399',1)
    }
    for (let row = 191; row <= 251; row += 9) line([[span*.09,row],[span*.91,row]],'#06162399',1)
    line([[span*.09,262],[span*.09,191],[span*.91,191],[span*.91,262]],'#ccedec',4)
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
    stadium()
    let point = position(now)
    if (phase === 'incoming' && point.top > 440) judge(point, now)
    const elapsed = (now - started) / 1000
    const returning = phase === 'return'
    const active = phase === 'incoming' && distance(point) <= 70
    const swingAngle = returning ? Math.sin(Math.min(1,elapsed/.34)*PI) : 0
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
    paint.translate(77*(1-swingAngle),40*(1-swingAngle))
    paint.rotate(-.55 + swingAngle*.86)
    if (racketImage.naturalWidth) paint.drawImage(racketImage,-61,-72,122,366)
    paint.restore()
    let label = '瞄准绿环'
    if (returning) {
      const travel = Math.min(1,elapsed/.61)
      point = {...impact}
      if (award) {
        point.left += (middle-impact.left)*travel
        point.top += (185-impact.top)*travel - 175*Math.sin(travel*PI)
        point.angle = Math.atan2(185-impact.top-175*PI*Math.cos(travel*PI),middle-impact.left)
        point.scale = 1-.78*travel
      } else point.top += 560*elapsed
      label = message
    } else if (phase === 'incoming') label = active ? '挥拍！' : '准备接球'
    else if (phase === 'finished') label = score + ' 分  ·  完美 ' + perfect + ' 次'
    else point = {left:middle,top:152,angle:1.04,scale:1.1}
    if (phase !== 'finished') bird(point)
    paint.font = 'bold 34px sans-serif'
    paint.textAlign = 'center'
    paint.fillStyle = returning && !award ? '#ffb295' : mint
    paint.fillText(label,middle,82)
    if (returning && elapsed >= .94) ball === 10 ? finish() : serve()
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
    started = performance.now()
    lane = score = combo = 0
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
  game.onclose = () => cancelAnimationFrame(request)
  game.onkeydown = event => {
    if (event.code === 'Space') {
      event.preventDefault()
      if (!event.repeat) swing()
    }
  }
  court.onpointerdown = swing
  strike.onclick = swing
})()
