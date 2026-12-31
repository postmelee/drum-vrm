// Keep the clip key in the data. Custom banks can always supply their
// own names and both viewers fall back to showing that exact key.
export const motionLabels = new Map(
  Object.entries({
    TwoStep: ['투스텝', 'Two-step'],
    Cross: ['교차 스텝', 'Cross step'],
    Rebound: ['반동 스텝', 'Rebound'],
    Stomp: ['스톰프', 'Stomp'],
    Stamp: ['발 구르기', 'Stamp'],
    Spread: ['양팔 벌리기', 'Spread'],
    Spin: ['회전 발차기', 'Wheel kick'],
    Hook: ['훅과 스텝', 'Hook'],
    Pivot: ['회전 스텝', 'Pivot'],
    Slam: ['슬램', 'Slam'],
    Windmill: ['윈드밀', 'Windmill'],
    Switchback: ['방향 전환 스텝', 'Switchback'],
    HeelFlick: ['뒤꿈치 차올리기', 'Heel flick'],
    ScissorSweep: ['가위 스텝', 'Scissor sweep'],
    LowDrive: ['낮게 밀고 나가기', 'Low drive'],
    DipAndRise: ['숙였다 일어서기', 'Dip and rise'],
    PushRecoil: ['밀고 물러서기', 'Push and recoil'],
    TuckBack: ['한 팔 당겨 접기', 'Single-arm recoil'],
    BraceDrop: ['양팔로 받아내기', 'Two-arm brace'],
  }),
);
