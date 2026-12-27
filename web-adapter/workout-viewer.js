// Only a native selection may return one summary for account review.
export function installWorkoutViewer(env, platform, viewer) {
  if (!['ios', 'android'].includes(platform) || env !== env.top) return
  const ios = platform === 'ios'
  if (env.location.hostname !== 'localhost' || env.location.port || env.location.protocol !== (ios ? 'capacitor:' : 'https:')) return
  const doc = env.document
  if (env.dispatchEvent && !env.trainOracleWorkoutPicker) {
    Object.defineProperty(env, 'trainOracleWorkoutPicker', {value: Object.freeze({
      platform, present: allowSelection => viewer.present({allowSelection: allowSelection === true})
    })})
    env.dispatchEvent(new Event('trainoracle:workout-ready'))
  }
  const place = () => {
    for (const section of doc.querySelectorAll('.device-connections')) {
      if (section.querySelector('[data-native-workout-slot]')) continue
      for (const row of section.querySelectorAll('.device-connections__providers li')) {
        const status = row.querySelector('span')
        const text = '이 기기에서만 조회 가능'
        if (status && status.textContent !== text && row.querySelector('strong')?.textContent.includes(ios ? 'Apple' : 'Health Connect')) {
          status.textContent = text
        }
      }
      const panel = section.querySelector('.coros-panel') ?? section.querySelector('.device-connections__providers')?.closest('details')
      if (!panel || section.querySelector('[data-workout-viewer]')) continue
      const region = doc.createElement('section')
      region.dataset.workoutViewer = platform
      region.className = 'coros-panel'
      const title = doc.createElement('h3')
      title.textContent = ios ? 'Apple 건강' : '삼성 헬스와 Health Connect'
      const button = doc.createElement('button')
      button.type = 'button'
      button.className = 'record-ui record-action'
      button.dataset.priority = 'secondary'
      button.textContent = ios ? '이 기기의 달리기 보기' : '이 기기의 운동 보기'
      const hint = doc.createElement('p')
      hint.setAttribute('role', 'status')
      hint.textContent = '최근 30일 기록을 확인할 수 있어요. 일지에는 저장되지 않아요.'
      button.addEventListener('click', async event => {
        if (!event.isTrusted || button.disabled || doc.visibilityState !== 'visible') return
        button.disabled = true
        try { await viewer.present() }
        catch { hint.textContent = '운동 화면을 열지 못했어요. 잠시 후 다시 시도해 주세요.' }
        finally { button.disabled = false }
      })
      region.append(title, hint, button)
      panel.before(region)
    }
  }
  const start = () => {
    place()
    const observer = new env.MutationObserver(place)
    observer.observe(doc.body, {childList:true, subtree:true})
    env.addEventListener('pagehide', () => observer.disconnect())
    env.addEventListener('pageshow', event => {
      if (event.persisted) {
        place()
        observer.observe(doc.body, {childList:true, subtree:true})
      }
    })
  }
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', start, {once:true})
  else start()
}
