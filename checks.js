// What SwingLab measures, the range it compares with, and what it says about it.
//
// range   inside is good
// margin  how far outside still counts as "needs work"; beyond it is an issue
// cap     the most confidence this check can earn on perfect video
// weight  how much it matters when ranking the top three
// family  checks that describe the same fault share one, so a fault is listed once
// source  'tour': built from published tour data, widened for camera error
//         'guide': a common coaching guideline, because no published range was found
// when    'miss': only shown on a swing that clearly misses it
// highOnly  too little is never a fault, only too much
// frame   which frame the number comes from, when it isn't the position itself
// unseen  looked for and not found: counts as not a miss, but there's no number to show
// retired no longer measured, kept so older saved swings can be read
// trial   new, and not yet checked against real swings: shown, but never spoken
//
// Distances are inches. Face-on: positive is toward the target. Down the line: positive is toward the ball.

import { insideAngle, clock } from './clubfind.js';

const DRILLS = {
  mirror: ['Mirror setup', 'Set up facing a mirror and match the position shown on the guide. Hold it for five seconds, step away, then repeat ten times.'],
  stanceClub: ['Feet under shoulders', 'Lay a club across your shoulders and let it point down to your feet. For an iron, your heels sit just under the ends of your shoulders. For a driver, go a little wider.'],
  wallHead: ['Head on the wall', 'Without a club, rest your forehead lightly on a wall in your golf posture. Make slow backswing and downswing turns without your head rolling along the wall.'],
  stickHip: ['Stick outside the trail hip', 'Push an alignment stick into the ground just outside your trail hip. Make backswings that turn the hip without bumping the stick.'],
  trailInside: ['Pressure inside the trail foot', 'Put a ball under the outside edge of your trail foot and swing. It stops you rolling to the outside, so you turn instead of slide.'],
  leadArmOnly: ['Lead arm only', 'Hold a short iron in your lead hand and make slow half swings. Let the arm swing long, without tugging or bending it.'],
  towelChest: ['Towel across the chest', 'Hold a towel under both armpits and hit half shots. Keeping it in place makes your arms and chest turn together.'],
  clubShoulders: ['Club across the shoulders', 'Cross your arms over a club on your chest. Turn back until the lead end of the club points at or beyond the ball.'],
  clubShouldersDown: ['Point the club at the ball', 'Cross your arms over a club on your chest in your golf posture. As you turn back, point the lead end down at the ball, not out level.'],
  stepThrough: ['Step drill', 'Start with your feet together. As the club nears the top, step your lead foot toward the target, then swing through.'],
  bump: ['Bump, then turn', 'Put an alignment stick just outside your lead hip. Start down by touching it with your hip, then turn your hips away behind you.'],
  feetTogether: ['Feet together', 'Hit half shots with your feet touching. If you slide or lunge, you’ll lose your balance straight away.'],
  headBack: ['Look at the back of the ball', 'Pick a dimple on the back of the ball and keep your eyes on that spot until it has gone. Start with half shots.'],
  pumpDrill: ['Pump drill', 'From the top, lower your hands to waist height and go back up, twice. On the third, swing through. Feel your lower body start each one.'],
  openImpact: ['Impact rehearsal', 'From your setup, move slowly into impact: hips turned toward the target, chest over the ball, hands ahead. Hold for three seconds, then hit a soft shot into that shape.'],
  bothArms: ['Nine to three', 'Swing from lead arm level to trail arm level at half speed. Finish with both arms long and the club pointing at the target.'],
  holdFinish: ['Hold the finish', 'Swing and hold your finish until the ball lands. Your belt buckle faces the target and your trail toe taps the ground freely.'],
  chair: ['Chair behind you', 'This one is hard, so build it up. Set up with your backside just touching a chair or wall. 1) No club, arms crossed: turn back onto your trail cheek, then through onto your lead cheek, slowly, ten times. Your whole backside doesn’t stay on, it rolls from one side to the other. 2) With a club, stop when your lead arm is level coming down and check you’re still touching. 3) Waist-high swings with a wedge at half speed. 4) Then full swings. Move on only when a step feels easy, and stop if anything hurts.'],
  hinge: ['Hip hinge', 'Stand tall with a club along your spine. Push your hips straight back until you see the ball, keeping the club on your head and tailbone. Then soften your knees.'],
  ballWall: ['Takeaway gate', 'Put a headcover just outside and just inside your hand path, a foot behind the ball. Take the club away through the gap.'],
  headcover: ['Headcover outside the ball', 'Place a headcover just outside and behind the ball. Swing down without touching it, so your hands drop before they move out.'],
  backToTarget: ['Keep your back to the target', 'From the top, start your arms down while your back still faces the target. Rehearse it slowly three times before each shot.'],
  trailTray: ['Waiter’s tray', 'Stop at the top and check that your trail palm faces up, as if holding a tray, and your lead arm lies across your shoulders.'],
  trainTracks: ['Train tracks', 'Lay one alignment stick on the ground pointing at your target, outside the ball, and a second one parallel to it along your toes. Set the clubface to the outer stick first, then your feet to the inner one.'],
  clubOnBody: ['Club across the body', 'At address, hold a club across your thighs, then your hips, then your chest. Each time it should point parallel to the stick at your toes, not at the target.'],
  stickAtTarget: ['Look from behind', 'Before each shot, stand behind the ball and pick a spot a foot in front of it on your line. Aim the clubface over that spot, then build your stance square to the face.'],
  wideTake: ['Low and wide', 'Put a ball a foot behind your clubhead. Start back by pushing it away along the ground with the club, with your chest and arms moving together.'],
  pocketStop: ['Stop at your pocket', 'Take the club back until your hands reach your trail pocket, then stop and look. Your hands should be over your toes, close to your trail leg, with the clubhead no lower than your hands. Do it twice slowly, then hit a half shot through the same spot.'],
  pocket: ['Elbow to pocket', 'From the top, feel your trail elbow drop toward your trail pocket before you turn. Rehearse it slowly, then swing.'],
  separation: ['Hips stay, shoulders go', 'Hold a club across your hips with your hands. Turn your shoulders as far as you can while the club stays pointing almost at the ball.'],
  stayDown: ['Brush the ground', 'Make half swings that brush the grass after the ball, holding your knee flex until the club is past your trail foot.'],
};
const d = (...ids) => ids.map((i) => ({ key: i, name: DRILLS[i][0], how: DRILLS[i][1] }));
export const ALL_DRILLS = DRILLS;

const bendDTL = (c, n) => c.leanFromVertical(c.hip(n), c.chest(n), c.sign);
const turned = (c, n, a, b) => c.wrap(c.turnFaceOn(c.world(n, a), c.world(n, b), c.sign) - c.turnFaceOn(c.world('address', a), c.world('address', b), c.sign));
const HANDS = 'LWr|TWr'; // either wrist will do: one often hides behind the other
const SH = ['LSh', 'TSh'], HIP = ['LHip', 'THip'], LEAD = ['LSh', 'LEl', 'LWr'], WR = ['LWr', 'TWr'], EAR = ['LEar', 'TEar'];

// The picture gives a second opinion on turn: shoulders look narrower as they turn. Disagreement lowers confidence.
const turnDoubt = (a, b) => (c) => {
  const w = (n) => Math.abs(c.pt(n, a)[0] - c.pt(n, b)[0]);
  const flat = (Math.acos(Math.min(1, w('top') / Math.max(1e-4, w('address')))) * 180) / Math.PI;
  const est = Math.min(90, Math.abs(turned(c, 'top', a, b)));
  return Math.abs(flat - est) > 28 ? 0.6 : 1;
};

export const CHECKS = [
  // ───────────── Face-on ─────────────
  {
    id: 'f-spine', view: 'face', position: 'address', label: 'Spine tilt', unit: '°', range: [1, 14], margin: 5, cap: 0.95, weight: 0.7, family: 'setup-tilt', source: 'guide', joints: [...SH, ...HIP],
    driver: { range: [5, 18] }, // more tilt away from the target with a driver: wider stance, ball forward
    value: (c) => c.leanFromVertical(c.hip('address'), c.chest('address'), -c.sign),
    about: 'How far your upper body leans away from the target at setup. A small lean helps you stay behind the ball.',
    good: 'A small lean away from the target. That sets you up to stay behind the ball.',
    low: 'Your upper body is level or leaning toward the target. That makes it hard to turn behind the ball and can lead to steep, thin or sliced shots.',
    high: 'You’re leaning well away from the target. That can make you hang back and hit the ground behind the ball.',
    lowDrills: d('mirror'), highDrills: d('mirror', 'feetTogether'), draw: 'spine',
  },
  {
    id: 'f-stance', view: 'face', position: 'address', label: 'Stance width', unit: '×', range: [1, 1.95], margin: 0.35, cap: 0.95, weight: 0.5, family: 'stance', source: 'guide', joints: ['LAn', 'TAn', ...SH],
    driver: { range: [1.15, 2.1] }, // tour drivers: feet about 2 in outside each shoulder
    value: (c) => Math.abs(c.pt('address', 'LAn')[0] - c.pt('address', 'TAn')[0]) / Math.abs(c.pt('address', 'LSh')[0] - c.pt('address', 'TSh')[0]),
    about: 'The gap between your ankles compared with your shoulders.',
    good: 'Wide enough to stay balanced and narrow enough to turn.',
    low: 'Your feet are closer together than your shoulders. It’s hard to keep your balance in a full swing.',
    high: 'Your stance is very wide. It stops your hips turning and makes it harder to get onto your lead side.',
    lowDrills: d('stanceClub'), highDrills: d('stanceClub', 'stepThrough'), draw: 'stance',
  },
  {
    id: 'f-takehead', view: 'face', position: 'takeaway', label: 'Head movement', unit: 'in', range: [-1.8, 1], margin: 1, cap: 0.95, weight: 0.6, family: 'head-back', source: 'guide', joints: EAR,
    value: (c) => c.along(c.head('address'), c.head('takeaway')),
    about: 'How far your head has drifted sideways since setup.',
    good: 'Your head stays quiet as the club starts back.',
    low: 'Your head is sliding away from the target early. You then have to find your way back to the ball on the way down.',
    high: 'Your head is moving toward the target as you start back. That’s the start of a reverse pivot.',
    lowDrills: d('wallHead', 'stickHip'), highDrills: d('wallHead', 'trailInside'), draw: 'plumb-head',
  },
  {
    id: 'f-takelift', view: 'face', position: 'takeaway', label: 'Hands lifting', unit: '°', range: [5, 38], margin: 8, cap: 0.8, weight: 0.6, family: 'takeaway-lift', source: 'guide', trial: true, joints: [HANDS],
    value: (c) => c.handsLeave('address', 'takeaway').angle,
    about: 'Which way your hands leave the ball. 0° is straight back, low along the ground, and 90° is straight up. In a good takeaway your chest turns and carries your hands back while they stay about pocket high. The target is a guideline.',
    good: 'Your hands go back with your turn and stay low.',
    low: 'Your hands are staying very low and dragging back. The club usually has to be lifted later to catch up.',
    high: 'Your hands are lifting instead of going back with your turn. That disconnects your arms from your chest, and it often leads to coming over the top.',
    lowDrills: d('mirror'), highDrills: d('pocketStop', 'towelChest'), draw: 'lift',
  },
  {
    id: 'f-takearm', view: 'face', position: 'takeaway', label: 'Lead arm', unit: '°', range: [155, 180], margin: 15, cap: 0.68, weight: 0.5, family: 'lead-arm-back', source: 'guide', joints: LEAD,
    value: (c) => c.jointAngle(c.pt('takeaway', 'LSh'), c.pt('takeaway', 'LEl'), c.pt('takeaway', 'LWr')),
    about: 'How straight your lead elbow is. 180° is fully straight.',
    good: 'Your lead arm is long, so the club starts back wide.',
    low: 'Your lead arm is already folding. The club gets narrow early, which costs you speed and consistent contact.',
    lowDrills: d('leadArmOnly', 'towelChest'), draw: 'lead-arm',
  },
  {
    id: 'f-sway', view: 'face', position: 'backswing', label: 'Hip sway', unit: 'in', range: [-3, 1], margin: 1.2, cap: 0.95, weight: 1, family: 'sway', source: 'tour', joints: HIP,
    value: (c) => c.along(c.hip('address'), c.hip('backswing')),
    about: 'How far your hips have moved sideways since setup. A little away from the target is normal.',
    good: 'Your hips are turning with only a small shift. That loads your trail side without sliding.',
    low: 'Your hips are sliding away from the target instead of turning. You have to slide all the way back to strike the ball cleanly.',
    high: 'Your hips are moving toward the target in the backswing. Your weight never loads into your trail side.',
    lowDrills: d('stickHip', 'trailInside'), highDrills: d('trailInside', 'clubShoulders'), draw: 'plumb-hip',
  },
  {
    id: 'f-topsway', view: 'face', position: 'top', label: 'Hip sway', unit: 'in', range: [-2.4, 1.3], margin: 1.2, cap: 0.95, weight: 0.95, family: 'sway', source: 'tour', joints: HIP,
    value: (c) => c.along(c.hip('address'), c.hip('top')),
    about: 'Where your hips are at the top, compared with setup. Tour hips are back close to where they started.',
    good: 'Your hips are back near where they started. That’s what tour players do at the top.',
    low: 'Your hips are still well away from the target at the top, so your downswing starts late.',
    high: 'Your hips are already well toward the target at the top. Your upper body usually tips back to balance it.',
    lowDrills: d('stickHip', 'stepThrough'), highDrills: d('trailInside'), draw: 'plumb-hip',
  },
  {
    id: 'f-toptilt', view: 'face', position: 'top', label: 'Shoulder tilt', unit: '°', range: [24, 47], margin: 9, cap: 0.6, weight: 0.7, family: 'shoulder-tilt-top', source: 'tour', estimate: true, joints: SH,
    value: (c) => c.tilt3D(c.world('top', 'LSh'), c.world('top', 'TSh')),
    about: 'How much lower your lead shoulder is than your trail shoulder at the top.',
    good: 'Your lead shoulder has turned down toward the ball, close to the tour average of 36°.',
    low: 'Your shoulders are turning too level. That usually means you’ve stood up out of your posture.',
    high: 'Your lead shoulder is dipping steeply. Your arms may be lifting instead of turning with your chest.',
    lowDrills: d('clubShouldersDown', 'chair'), highDrills: d('clubShoulders'), draw: 'shoulders',
  },
  {
    id: 'f-topturn', view: 'face', position: 'top', label: 'Shoulder turn', unit: '°', range: [76, 118], margin: 16, cap: 0.5, weight: 0.7, family: 'shoulder-turn', source: 'tour', estimate: true, joints: SH, doubt: turnDoubt('LSh', 'TSh'),
    value: (c) => -turned(c, 'top', 'LSh', 'TSh'),
    about: 'How far your shoulders have turned since setup. One camera can only estimate this.',
    good: 'A full turn. Tour players average about 98°.',
    low: 'Your shoulders look short of a full turn. Your arms then have to supply the rest of the backswing.',
    high: 'This is a very big turn. It’s only a problem if you lose your balance or your lead arm folds.',
    lowDrills: d('clubShoulders', 'backToTarget'), highDrills: d('towelChest'), draw: 'shoulders',
  },
  {
    id: 'f-tophip', view: 'face', position: 'top', label: 'Hip turn', unit: '°', range: [28, 62], margin: 13, cap: 0.48, weight: 0.5, family: 'hip-turn-top', source: 'tour', estimate: true, joints: HIP, doubt: turnDoubt('LHip', 'THip'),
    value: (c) => -turned(c, 'top', 'LHip', 'THip'),
    about: 'How far your hips have turned since setup. One camera can only estimate this.',
    good: 'Your hips have turned enough to free your shoulders. Tour players average about 40°.',
    low: 'Your hips look restricted, which limits how far your shoulders can turn.',
    high: 'Your hips look turned a long way, which leaves less stretch between hips and shoulders.',
    lowDrills: d('clubShoulders', 'trailInside'), highDrills: d('trailInside'), draw: 'hips',
  },
  {
    id: 'f-xfactor', view: 'face', position: 'top', label: 'X-Factor', unit: '°', range: [35, 72], margin: 12, cap: 0.42, weight: 0.5, family: 'x-factor', source: 'tour', estimate: true, joints: [...SH, ...HIP], doubt: (c) => Math.min(turnDoubt('LSh', 'TSh')(c), turnDoubt('LHip', 'THip')(c)),
    value: (c) => turned(c, 'top', 'LHip', 'THip') - turned(c, 'top', 'LSh', 'TSh'),
    about: 'Shoulder turn minus hip turn at the top: the stretch between your upper and lower body. Tour averages of about 98° for the chest and 40° for the hips put it near 58°. One camera can only estimate this.',
    good: 'Your shoulders have turned well past your hips, so there’s stretch to unwind.',
    low: 'Your hips and shoulders turned almost together, so there’s little stretch between them. Often the hips have turned too far, or the shoulders not far enough.',
    high: 'There’s a very large gap between your shoulder and hip turn. Fine if you’re flexible, but check your hips aren’t locked.',
    lowDrills: d('separation', 'clubShoulders'), highDrills: d('trailInside'), draw: 'shoulders',
  },
  {
    id: 'f-toparm', view: 'face', position: 'top', label: 'Lead arm', unit: '°', range: [142, 180], margin: 18, cap: 0.66, weight: 0.65, family: 'lead-arm-back', source: 'guide', joints: LEAD,
    value: (c) => c.jointAngle(c.pt('top', 'LSh'), c.pt('top', 'LEl'), c.pt('top', 'LWr')),
    about: 'How straight your lead elbow is at the top. Slightly soft is fine.',
    good: 'Your lead arm has kept its width.',
    low: 'Your lead arm has folded at the top. It has to straighten again before impact, which makes contact inconsistent.',
    lowDrills: d('leadArmOnly', 'towelChest'), draw: 'lead-arm',
  },
  {
    id: 'f-lead', view: 'face', position: 'transition', label: 'Hips start first', unit: 'in', range: [0.1, 3.5], margin: 0.8, cap: 0.62, weight: 0.8, family: 'hip-shift', source: 'guide', needsRate: 100, joints: HIP,
    value: (c) => c.along(c.hip('top'), c.hip('transition')),
    about: 'How far your hips move toward the target as your hands start down. This happens fast, so it needs slo-mo video.',
    good: 'Your hips move toward the target before your arms come down.',
    low: 'Your arms are starting the downswing before your hips. That often throws the club outside the ball.',
    high: 'Your hips are lunging toward the target, which can leave your arms behind.',
    lowDrills: d('stepThrough', 'pumpDrill'), highDrills: d('bump', 'feetTogether'), draw: 'plumb-hip',
  },
  {
    id: 'f-downhip', view: 'face', position: 'downswing', label: 'Hip shift', unit: 'in', range: [0.6, 5.5], margin: 1.5, cap: 0.68, weight: 0.8, family: 'hip-shift', source: 'guide', joints: HIP,
    value: (c) => c.along(c.hip('address'), c.hip('downswing')),
    about: 'How far your hips have moved toward the target since setup.',
    good: 'Your hips are already moving onto your lead side.',
    low: 'Your hips are hanging back as the club comes down. That leads to fat and thin shots.',
    high: 'Your hips have slid a long way toward the target without turning.',
    lowDrills: d('stepThrough', 'bump'), highDrills: d('bump', 'feetTogether'), draw: 'plumb-hip',
  },
  {
    id: 'f-downhead', view: 'face', position: 'downswing', label: 'Head position', unit: 'in', range: [-4.5, 1], margin: 1.5, cap: 0.68, weight: 0.75, family: 'head-down', source: 'guide', joints: EAR,
    driver: { range: [-6, 0.5] },
    value: (c) => c.along(c.head('address'), c.head('downswing')),
    about: 'Where your head is compared with setup. It should stay level with or behind where it started.',
    good: 'Your head is staying back while your hips move forward.',
    low: 'Your head has dropped well back from the target. You’re likely to hit the ground early.',
    high: 'Your head is lunging toward the target ahead of the club. That steepens the swing.',
    lowDrills: d('stepThrough'), highDrills: d('headBack', 'wallHead'), draw: 'plumb-head',
  },
  {
    id: 'f-impacthip', view: 'face', position: 'impact', label: 'Hip shift', unit: 'in', range: [2, 6.8], margin: 1.6, cap: 0.68, weight: 1, family: 'hip-shift', source: 'tour', joints: HIP,
    value: (c) => c.along(c.hip('address'), c.hip('impact')),
    about: 'How far your hips are toward the target at impact. Most tour players are between 3 and 6 inches.',
    good: 'Your hips are well onto your lead side at impact, in the tour range.',
    low: 'Your hips haven’t moved far enough toward the target. The low point of the swing ends up behind the ball.',
    high: 'Your hips have slid past the tour range, which usually means they moved sideways more than they turned.',
    lowDrills: d('stepThrough', 'bump'), highDrills: d('bump', 'openImpact'), draw: 'plumb-hip',
  },
  {
    id: 'f-impacthead', view: 'face', position: 'impact', label: 'Head position', unit: 'in', range: [-5, 1], margin: 1.5, cap: 0.68, weight: 0.85, family: 'head-down', source: 'guide', joints: EAR,
    driver: { range: [-7, 0.5] }, // the head stays further behind a teed-up ball
    value: (c) => c.along(c.head('address'), c.head('impact')),
    about: 'Where your head is at impact compared with setup.',
    good: 'Your head is level with or behind its starting spot, so you can hit against a steady upper body.',
    low: 'Your head has fallen back behind the ball. Expect fat or thin shots and weak contact.',
    high: 'Your head has moved ahead of where it started. That can cause pulls, slices and steep divots.',
    lowDrills: d('stepThrough', 'openImpact'), highDrills: d('headBack', 'feetTogether'), draw: 'plumb-head',
  },
  {
    id: 'f-impacttilt', view: 'face', position: 'impact', label: 'Shoulder tilt', unit: '°', range: [18, 50], margin: 10, cap: 0.58, weight: 0.6, family: 'shoulder-tilt-impact', source: 'tour', estimate: true, joints: SH,
    driver: { range: [22, 52] }, // more axis tilt at impact with a driver
    value: (c) => c.tilt3D(c.world('impact', 'TSh'), c.world('impact', 'LSh')),
    about: 'How much lower your trail shoulder is than your lead shoulder at impact.',
    good: 'Your trail shoulder is working down and under. The tour average is 39°.',
    low: 'Your shoulders are level at impact, so your trail shoulder is moving out over the ball instead of under.',
    high: 'Your trail shoulder is dropping a long way. You may be hanging back.',
    lowDrills: d('openImpact', 'pumpDrill'), highDrills: d('stepThrough'), draw: 'shoulders',
  },
  {
    id: 'f-impactarm', view: 'face', position: 'impact', label: 'Lead arm', unit: '°', range: [150, 180], margin: 15, cap: 0.62, weight: 0.75, family: 'lead-arm-impact', source: 'guide', joints: LEAD,
    value: (c) => c.jointAngle(c.pt('impact', 'LSh'), c.pt('impact', 'LEl'), c.pt('impact', 'LWr')),
    about: 'How straight your lead elbow is as you strike the ball.',
    good: 'Your lead arm is long at impact, which keeps the low point steady.',
    low: 'Your lead elbow is bent at impact. It’s often called a chicken wing, and it costs distance and adds slice.',
    lowDrills: d('bothArms', 'towelChest'), draw: 'lead-arm',
  },
  {
    id: 'f-impactturn', view: 'face', position: 'impact', label: 'Hip turn', unit: '°', range: [18, 58], margin: 15, cap: 0.42, weight: 0.6, family: 'hip-turn-impact', source: 'tour', estimate: true, joints: HIP,
    value: (c) => turned(c, 'impact', 'LHip', 'THip'),
    about: 'How open your hips are at impact. One camera can only give a rough figure.',
    good: 'Your hips look open to the target. The tour average is 36° to 40°.',
    low: 'Your hips may be stalling, which leaves your hands to square the club.',
    high: 'Your hips look very open at impact.',
    lowDrills: d('openImpact', 'bump'), highDrills: d('feetTogether'), draw: 'hips',
  },
  {
    id: 'f-lift', view: 'face', position: 'impact', label: 'Hip height', unit: 'in', signed: true, range: [-1.5, 3], margin: 1.5, cap: 0.6, weight: 0.6, family: 'lift', source: 'guide', joints: HIP,
    value: (c) => (c.hip('address')[1] - c.hip('impact')[1]) * c.inch,
    about: 'How much higher or lower your hips are at impact than at setup. Positive is higher. A little rise as your lead leg straightens is normal.',
    good: 'Your hips are close to their setup height at impact.',
    low: 'Your hips have dropped down at impact. You’re squatting into the ball, which moves the low point and can cause fat shots.',
    high: 'Your hips have risen a long way by impact. You’re standing up out of the shot, which leads to thin and heeled strikes.',
    lowDrills: d('openImpact'), highDrills: d('stayDown', 'chair'), draw: 'hips',
  },
  {
    id: 'f-extend', view: 'face', position: 'follow', label: 'Trail arm extension', unit: '°', range: [138, 180], margin: 20, cap: 0.62, weight: 0.5, family: 'extension', source: 'guide', joints: ['TSh', 'TEl', 'TWr'],
    value: (c) => c.jointAngle(c.pt('follow', 'TSh'), c.pt('follow', 'TEl'), c.pt('follow', 'TWr')),
    about: 'How straight your trail arm is just after impact.',
    good: 'Your trail arm is extending through the shot.',
    low: 'Your trail arm is still bent after impact, so you’re pulling the club in instead of swinging through.',
    lowDrills: d('bothArms'), draw: 'trail-arm',
  },
  {
    id: 'f-finish', view: 'face', position: 'finish', label: 'Hips over lead foot', unit: '%', range: [76, 130], margin: 14, cap: 0.92, weight: 0.8, family: 'finish', source: 'guide', joints: HIP,
    value: (c) => {
      const a = c.pt('address', 'TAn'), b = c.pt('address', 'LAn');
      return (100 * c.along(a, c.hip('finish'))) / c.along(a, b);
    },
    about: 'Where your hips finish between your feet. 0% is over the trail foot and 100% is over the lead foot. This is position, not measured pressure.',
    good: 'You’ve finished on your lead side.',
    low: 'Your hips finish between your feet or further back, so your weight never got through the shot.',
    high: 'You’ve gone past your lead foot, which suggests a slide or a loss of balance.',
    lowDrills: d('holdFinish', 'stepThrough'), highDrills: d('holdFinish', 'feetTogether'), draw: 'plumb-foot',
  },

  // ───────────── Down the line ─────────────
  {
    id: 'd-bend', view: 'dtl', position: 'address', label: 'Forward bend', unit: '°', range: [24, 47], margin: 7, cap: 0.95, weight: 0.8, family: 'setup-bend', source: 'guide', joints: [...SH, ...HIP],
    driver: { range: [22, 44] }, // standing a little taller, further from the ball
    value: (c) => bendDTL(c, 'address'),
    about: 'How far your upper body tips toward the ball from your hips.',
    good: 'Good forward bend from the hips, with room for your arms to swing.',
    low: 'You’re standing quite upright. Your arms have no room, so the swing gets flat and around you.',
    high: 'You’re bent well over the ball. It’s hard to hold that through the swing, so most golfers stand up out of it.',
    lowDrills: d('hinge', 'mirror'), highDrills: d('hinge', 'mirror'), draw: 'spine',
  },
  {
    id: 'd-feet', view: 'dtl', position: 'address', label: 'Feet aim', unit: '°', aim: true, range: [-4, 4], margin: 5, cap: 0.64, weight: 0.65, family: 'alignment', source: 'guide', estimate: true, joints: ['LHe', 'LTo', 'THe', 'TTo'],
    value: (c) => c.aim.feet(),
    about: 'Which way your feet point compared with your aim line, the line straight out from the camera. Your feet and shoulders should run parallel to it, like the inner rail of a train track. For this to mean anything, the phone has to sit behind you looking straight down the line your clubface aims at.',
    good: 'Your feet are parallel to your aim line.',
    low: 'Your feet are closed: aimed right of your line for a right-handed golfer. That encourages an in-to-out swing, pushes and hooks.',
    high: 'Your feet are open: aimed left of your line for a right-handed golfer. That encourages an out-to-in swing, pulls and slices.',
    lowDrills: d('trainTracks', 'stickAtTarget'), highDrills: d('trainTracks', 'stickAtTarget'), draw: 'rails',
  },
  {
    id: 'd-hips', view: 'dtl', position: 'address', label: 'Hip aim', unit: '°', aim: true, range: [-4, 4], margin: 5, cap: 0.58, weight: 0.65, family: 'alignment', source: 'guide', estimate: true, joints: HIP,
    value: (c) => c.aim.hips(),
    // Not measured any more. From behind, your lead hip is hidden, so the tracker guesses where it is, and two inches out reads as
    // about 15 degrees. It called square hips open on every swing. Kept here only so swings saved before 2.0.1 can still be opened.
    retired: true,
    about: 'Which way your hips point compared with your aim line. They should run parallel to it, like your feet.',
    good: 'Your hips are parallel to your aim line.',
    low: 'Your hips are closed to your aim line, turned away from the target before you start.',
    high: 'Your hips are open to your aim line, already turned toward the target before you start.',
    lowDrills: d('clubOnBody', 'trainTracks'), highDrills: d('clubOnBody', 'trainTracks'), draw: 'rails',
  },
  {
    id: 'd-shoulders', view: 'dtl', position: 'address', label: 'Shoulder aim', unit: '°', aim: true, range: [-4, 4], margin: 5, cap: 0.56, weight: 0.85, family: 'alignment', source: 'guide', estimate: true, joints: SH,
    value: (c) => c.aim.shoulders(),
    // Your lead shoulder is hidden from here too, so it's only called when your feet, which can be seen, point the same way. Never lean
    // on the hips for this: both hidden sides tend to be guessed wrong in the same direction.
    doubt: (c) => { const v = c.aim.shoulders(), f = c.aim.feet(); return Math.abs(v) > 4 && !(Math.sign(f) === Math.sign(v) && Math.abs(f) > 4) ? 0.5 : 1; },
    about: 'Which way your shoulders point compared with your aim line. Coaches rate this the most important body line, because your arms tend to swing along it. Your lead shoulder is hidden from behind, so this is only called when your feet point the same way.',
    good: 'Your shoulders are parallel to your aim line.',
    low: 'Your shoulders are closed: aimed right of your line for a right-handed golfer. Your arms will tend to swing out to the right.',
    high: 'Your shoulders are open: aimed left of your line for a right-handed golfer. Open shoulders are a common cause of an over-the-top swing and a pull or slice.',
    lowDrills: d('clubOnBody', 'trainTracks'), highDrills: d('clubOnBody', 'trainTracks'), draw: 'rails',
  },
  {
    id: 'd-knee', view: 'dtl', position: 'address', label: 'Knee flex', unit: '°', range: [10, 40], margin: 8, cap: 0.92, weight: 0.45, family: 'setup-knee', source: 'guide', joints: ['THip', 'TKn', 'TAn'],
    value: (c) => 180 - c.jointAngle(c.pt('address', 'THip'), c.pt('address', 'TKn'), c.pt('address', 'TAn')),
    about: 'How bent your trail knee is at setup.',
    good: 'Your knees are soft and ready to move.',
    low: 'Your legs are nearly straight, which limits your hip turn and your balance.',
    high: 'Your knees are very bent. You’ll tend to rise as you swing.',
    lowDrills: d('hinge'), highDrills: d('hinge', 'mirror'), draw: 'trail-leg',
  },
  {
    id: 'd-takehands', view: 'dtl', position: 'takeaway', label: 'Takeaway path', unit: 'in', range: [-4, 4], margin: 2.5, cap: 0.7, weight: 0.7, family: 'takeaway-path', source: 'guide', joints: [HANDS],
    value: (c) => c.handsOut(4).inches, frame: (c) => c.handsOut(4).i,
    about: 'How far your hands move in toward your body or out toward the ball as you start back. Negative is in. The goal is close to straight back. If they push out, this is the farthest they get early in the backswing, which can be just after the shaft is level. This follows your hands, not the clubhead: the club can be inside or outside while your hands go out. Club at P2 looks for that.',
    good: 'Your hands start back nearly straight, neither pulled in nor pushed out.',
    low: 'Your hands are pulling in behind you early. The club gets stuck behind you and often loops over the top on the way down.',
    high: 'Your hands are pushing forward, out toward the ball, instead of going straight back. That takes your arms away from your turn and sets up a steep, over-the-top downswing.',
    lowDrills: d('ballWall', 'wideTake'), highDrills: d('pocketStop', 'ballWall', 'towelChest'), draw: 'hands-out',
  },
  {
    // The one check that looks for the club itself. Taken inside or outside, the shaft shows as a long line from the hands.
    id: 'd-p2club', view: 'dtl', position: 'takeaway', label: 'Club at P2', unit: 'clock', range: [-22.5, 22.4], margin: 12, when: 'miss', cap: 0.62, weight: 0.85, family: 'club-p2', source: 'guide', trial: true, joints: [HANDS],
    // The target is 2:30 to 3:30: in line with the hands is the ideal, and coaches allow the head just outside them. A reading is given to the nearest half hour, so the limits are where it stops saying 2:30 or 3:30:
    // two swings that both say 2:30 always get the same answer. Seen just before and after level but not at it, the club was on line.
    // Never seen at all, there's nothing to say: that isn't the same as good.
    // Cut off by the side of the picture it points out at least this far: enough to call a miss, never enough to call it good.
    value: (c) => {
      if (!c.shaft || (c.shaft.none && !Number.isFinite(c.shaft.i))) return NaN;
      if (c.shaft.none) return 0;
      const v = insideAngle(c.clubInches(), c.club, c.phoneAway); return c.clubCut && v >= -22.5 && v <= 22.4 ? NaN : v;
    },
    unseen: (c) => !!c.shaft?.none, marked: (c) => c.shaft?.by === 'you' || !!c.shaft?.to, // seen or marked: always shown, good or not
    about: 'Where the club points when the shaft is level going back, known as P2. Picture a clock lying on the ground around you: the ball is at 12, and 3 is straight back along your toes. At 3 the club points at the camera and barely shows. At 4 it’s well inside, behind you. At 1 it’s well outside, out over the ball. In line with your hands, or just outside them, is what coaches look for. SwingLab looks for the shaft in the video, and it can only see it once it’s clearly one or the other. When it can’t pick the club out, or the club runs out of the picture, there’s no reading here. Check that the line sits on your club; if not, mark the clubhead yourself. It allows for the clubhead being nearer the phone than your hands, going by how big you look, so film with the 1× lens. It’s good to about half an hour on the clock.',
    good: 'The club points back close to your toe line here.',
    low: 'The club is well outside at P2, out over the ball instead of pointing back along your toes. It gets there when your hands push out and your wrists hinge the club up before your chest turns. From here it’s easy to come down steep.',
    high: 'The club is too far inside at P2, wrapped behind you instead of pointing back along your toes. From here it usually has to be lifted and thrown over the top, or it gets stuck behind you.',
    lowDrills: d('pocketStop', 'wideTake', 'towelChest'), highDrills: d('pocketStop', 'ballWall', 'wideTake'), draw: 'club-line',
  },
  {
    id: 'd-takelift', view: 'dtl', position: 'takeaway', label: 'Hands lifting', unit: '°', range: [5, 38], margin: 8, cap: 0.55, weight: 0.6, family: 'takeaway-lift', source: 'guide', trial: true, estimate: true, joints: [HANDS],
    value: (c) => c.handsLeave('address', 'takeaway').angle,
    doubt: (c) => (c.handsLeave('address', 'takeaway').far < 3 ? 0.5 : 1), // hands that seem not to go back at all: the depth didn't come out
    about: 'Which way your hands leave the ball. 0° is straight back, low along the ground, and 90° is straight up. In a good takeaway your chest turns and carries your hands back while they stay about pocket high. From behind, how far back they go is an estimate, so face-on video reads this better. The target is a guideline.',
    good: 'Your hands go back with your turn and stay low.',
    low: 'Your hands are staying very low and dragging back. The club usually has to be lifted later to catch up.',
    high: 'Your hands are lifting instead of going back with your turn. That disconnects your arms from your chest, and it often leads to coming over the top.',
    lowDrills: d('mirror'), highDrills: d('pocketStop', 'towelChest'), draw: 'lift',
  },
  {
    id: 'd-takepost', view: 'dtl', position: 'takeaway', label: 'Posture held', unit: '°', signed: true, range: [-6, 6], margin: 4, cap: 0.92, weight: 0.5, family: 'posture-back', source: 'guide', joints: [...SH, ...HIP],
    value: (c) => bendDTL(c, 'takeaway') - bendDTL(c, 'address'),
    about: 'How much your forward bend has changed as the club starts back. Negative means you’re standing up.',
    good: 'You’re keeping your setup posture as the club starts back.',
    low: 'You’re already standing up in the takeaway. The rest of the backswing has to rise with it.',
    high: 'Your chest is dropping toward the ball as you start back.',
    lowDrills: d('chair', 'clubShouldersDown'), highDrills: d('wallHead'), draw: 'spine',
  },
  {
    id: 'd-backposture', view: 'dtl', position: 'backswing', label: 'Posture held', unit: '°', signed: true, range: [-7, 8], margin: 5, cap: 0.92, weight: 0.8, family: 'posture-back', source: 'guide', joints: [...SH, ...HIP],
    value: (c) => bendDTL(c, 'backswing') - bendDTL(c, 'address'),
    about: 'How much your forward bend has changed since setup. Negative means you’ve stood up.',
    good: 'You’re turning around the same spine angle you set up with.',
    low: 'You’re standing up in the backswing. You then have to dip back down to reach the ball.',
    high: 'Your chest is dropping toward the ball as you turn.',
    lowDrills: d('clubShouldersDown', 'chair'), highDrills: d('wallHead', 'clubShoulders'), draw: 'spine',
  },
  {
    id: 'd-backplane', view: 'dtl', position: 'backswing', label: 'On plane', unit: 'in', signed: true, range: [-7, 8], margin: 5, cap: 0.56, weight: 0.55, family: 'arm-plane', source: 'guide', joints: [HANDS, 'TSh'],
    value: (c) => c.fromPlane(c.hands('backswing')),
    about: 'Where your hands are, with your lead arm level, compared with a line from your hands at setup up through your trail shoulder. Positive is above the line, out toward the ball (steeper), negative is below it (flatter). A good spot is hands over the balls of your feet, covering your chest. This follows your hands, not the club, and the target is a guideline.',
    good: 'Your hands are in the usual zone for this point in the backswing.',
    low: 'Your hands are below the line: a flat, around-the-body backswing. It tends to lead to blocks, hooks or a club that gets stuck.',
    high: 'Your hands are well above the line: a steep, lifted backswing. It tends to come down steep too.',
    lowDrills: d('wideTake', 'trailTray'), highDrills: d('towelChest', 'trailTray'), draw: 'plane',
  },
  {
    id: 'd-topposture', view: 'dtl', position: 'top', label: 'Posture held', unit: '°', signed: true, range: [-8, 8], margin: 5, cap: 0.88, weight: 0.85, family: 'posture-back', source: 'guide', joints: [...SH, ...HIP],
    value: (c) => bendDTL(c, 'top') - bendDTL(c, 'address'),
    about: 'How much your forward bend has changed by the top. Negative means you’ve stood up.',
    good: 'You’ve kept your spine angle to the top.',
    low: 'You’ve stood up by the top of the backswing. Contact becomes a matter of timing.',
    high: 'You’ve dropped down by the top, so you have to rise again on the way through.',
    lowDrills: d('clubShouldersDown', 'chair'), highDrills: d('wallHead'), draw: 'spine',
  },
  {
    id: 'd-topplane', view: 'dtl', position: 'top', label: 'Arm plane', unit: '°', signed: true, range: [-12, 30], margin: 12, cap: 0.6, weight: 0.65, family: 'arm-plane', source: 'guide', joints: ['LSh', 'TSh', 'LWr'],
    value: (c) => {
      const a = c.pt('top', 'LSh'), b = c.pt('top', 'TSh'), h = c.pt('top', 'LWr');
      const rise = (p) => (Math.atan2(a[1] - p[1], c.sign * (a[0] - p[0])) * 180) / Math.PI;
      return c.wrap(rise(h) - rise(b));
    },
    about: 'The angle of your lead arm compared with your shoulders. 0° is level with them and positive is more upright. This is your arm, not the club.',
    good: 'Your lead arm sits close to the line of your shoulders, or a little above it.',
    low: 'Your lead arm is below your shoulder line. That’s a flat position, and hooks and blocks can follow.',
    high: 'Your lead arm is well above your shoulder line. An upright position tends to come down steeply.',
    lowDrills: d('trailTray', 'clubShoulders'), highDrills: d('towelChest', 'trailTray'), draw: 'arm-plane',
  },
  {
    id: 'd-topthrust', view: 'dtl', position: 'top', label: 'Hip depth', unit: 'in', range: [-3.5, 1.1], margin: 1.1, cap: 0.88, weight: 0.65, family: 'thrust', source: 'guide', joints: HIP,
    value: (c) => c.along(c.hip('address'), c.hip('top')),
    about: 'Whether your hips have moved toward the ball since setup.',
    good: 'Your hips have stayed back, leaving room for your arms.',
    low: 'Your hips have moved well back, which can pull you onto your heels.',
    high: 'Your hips are moving toward the ball in the backswing, so your arms are running out of room already.',
    lowDrills: d('mirror'), highDrills: d('chair'), draw: 'plumb-hip',
  },
  {
    id: 'd-path', view: 'dtl', position: 'transition', label: 'Downswing path', unit: 'in', io: true, range: [-11, 2], margin: 2, cap: 0.62, weight: 0.95, family: 'over-the-top', source: 'guide', joints: [HANDS],
    value: (c) => {
      // Compare the two paths at the same height, with the lead arm about level.
      const y = c.hands('downswing')[1];
      let best = c.pos.backswing, gap = Infinity;
      for (let i = c.pos.address; i <= c.pos.top; i++) { const g = Math.abs(c.hands(i)[1] - y); if (g < gap) { gap = g; best = i; } }
      return c.along(c.hands(best), c.hands('downswing'));
    },
    about: 'Whether your hands come down inside or outside the way they went up, compared at the same height. Inside is closer to your body, outside is closer to the ball. Well outside is over the top. It only compares you with your own backswing, so if your hands go out going back, coming down inside that can still be steep. This follows your hands, not the club.',
    good: 'Your hands come down close to or inside the way they went up.',
    low: 'Your hands are dropping a long way behind you, which can leave the club stuck.',
    high: 'Your hands are coming down outside the way they went up. That’s the classic over-the-top move, and it leads to pulls and slices.',
    lowDrills: d('pumpDrill'), highDrills: d('headcover', 'backToTarget'), draw: 'hand-path',
  },
  {
    id: 'd-pocket', view: 'dtl', position: 'downswing', label: 'Hands drop', unit: '°', signed: true, range: [10, 50], margin: 10, cap: 0.6, weight: 0.85, family: 'shallow', source: 'guide', joints: [HANDS],
    value: (c) => {
      // Direction the hands travel from the top until the lead arm is level coming down. 0° is straight down; positive is toward the ball.
      const a = c.hands('top'), b = c.hands('downswing');
      return (Math.atan2(c.sign * (b[0] - a[0]), b[1] - a[1]) * 180) / Math.PI;
    },
    about: 'Which way your hands travel from the top until your lead arm is level on the way down, seen from behind. 0° is straight down and positive is out toward the ball. This is the "drop your hands to your trail pocket" move that shallows the club. Even when it feels like dropping straight to your pocket, your body’s turn carries your hands a little toward the ball, so a good drop shows here as roughly 10° to 50°. More than that, and your hands are going out more than down: the club steepens, the start of over the top. Less, and they fall straight down or behind you. This follows your hands, not the club, and the target is a guideline.',
    good: 'Your hands drop down from the top, toward your trail pocket, instead of out at the ball. That’s the move that shallows the club.',
    low: 'Your hands fall straight down or even back behind you from the top. Some drop is good, but this much can get the club stuck behind you.',
    high: 'Your hands go out toward the ball from the top instead of dropping to your trail pocket, so the club steepens instead of shallowing.',
    lowDrills: d('pumpDrill'), highDrills: d('pocket', 'pumpDrill'), draw: 'pocket',
  },

  {
    id: 'd-ott', view: 'dtl', position: 'downswing', label: 'Over the top', unit: 'in', signed: true, range: [-10, 2.5], margin: 2.5, cap: 0.6, weight: 1, family: 'over-the-top', source: 'guide', joints: [HANDS, 'TSh'],
    value: (c) => c.fromPlane(c.hands('downswing')) - c.fromPlane(c.hands('backswing')),
    about: 'With your lead arm level on the way down, how far your hands are above or below where they were at the same point going back. Positive means above: over the top. Negative means below: coming from the inside. This follows your hands, not the club. It stands in for Hands in the slot when the ball can’t be seen in the video.',
    good: 'Your hands are coming down close to or under the path they went back on. That’s swinging from the inside.',
    low: 'Your hands have dropped a long way under your backswing path. Some is good, but this much can leave the club stuck behind you, with blocks and hooks.',
    high: 'Your hands are coming down well above the path they went back on. That’s over the top, and it’s the usual cause of pulls and slices.',
    lowDrills: d('pumpDrill'), highDrills: d('pocket', 'headcover', 'backToTarget'), draw: 'plane',
  },
  {
    id: 'd-slot', view: 'dtl', position: 'downswing', label: 'Hands in the slot', unit: 'in', signed: true, range: [-7, 5], margin: 2, cap: 0.62, weight: 0.95, family: 'over-the-top', source: 'guide', trial: true, joints: [HANDS, 'TSh'],
    // Only with the real ball: a guessed one can be several inches off, and so would this be. The top is the wedge's own top edge:
    // tour players measured by eye come down through the upper half of the slot, some right at that edge.
    value: (c) => c.aboveSlot(c.levelDown()),
    about: 'With your lead arm level coming down, how far your hands are above or below the middle of the slot, the blue wedge from the ball up to your trail shoulder. Positive is above it, out toward the ball: steep. Negative is below it. It’s set by your own ball and setup, so it doesn’t depend on your backswing or on where your top is. This follows your hands, not the club. It needs the ball to be seen in the video. When it isn’t, you’ll see Over the top here instead.',
    good: 'Your hands are in the slot, with room to swing from the inside.',
    low: 'Your hands are well under the slot, behind you. The club can get stuck there, with blocks and hooks.',
    high: 'Your hands are above the slot, out toward the ball, so the club comes down steep. That can happen even when they’re inside the path they took going back.',
    lowDrills: d('pumpDrill'), highDrills: d('pocket', 'pumpDrill', 'backToTarget'), draw: 'slot',
  },
  {
    id: 'd-chesthands', view: 'dtl', position: 'downswing', label: 'Hands past your chest', unit: 'in', signed: true, range: [-12, 3], margin: 2.5, highOnly: true, when: 'miss', cap: 0.62, weight: 0.9, family: 'over-the-top', source: 'guide', trial: true, joints: [HANDS, 'TSh', 'TEl', ...HIP],
    value: (c) => c.pastSpine(c.levelDown()),
    // A second opinion: the hands should also be well in front of the trail bicep. If they aren't, it isn't called a miss.
    doubt: (c) => (c.pastSpine(c.levelDown()) > 1.5 && c.pastBicep(c.levelDown()) < 5 ? 0.5 : 1),
    about: 'With your hands chest high coming down, how far they are past the line up the middle of your chest, which from behind looks the same as your spine line. Positive is past it, toward the ball. They should still be behind it here, near your trail bicep. It’s only judged at this moment, because your hands move in front of your chest later in every swing, and it’s only shown when it’s off. The clubhead can still be thrown out when your hands are fine.',
    good: 'Your hands are still behind your chest line, with room to swing from the inside.',
    low: 'Your hands are well behind your chest line.',
    high: 'Your hands are already past your chest line, out toward the ball, while they’re still chest high. They’ve gone out instead of down, which is a sign of coming over the top.',
    lowDrills: d('pumpDrill'), highDrills: d('pocket', 'pumpDrill', 'backToTarget'), draw: 'chest-line',
  },
  {
    id: 'd-downthrust', view: 'dtl', position: 'downswing', label: 'Hip thrust', unit: 'in', range: [-3.5, 1], margin: 1.2, cap: 0.68, weight: 0.9, family: 'thrust', source: 'guide', joints: HIP,
    value: (c) => c.along(c.hip('address'), c.hip('downswing')),
    about: 'How far your hips have moved toward the ball since setup.',
    good: 'Your hips are staying back as they turn.',
    low: 'Your hips have moved well away from the ball.',
    high: 'Your hips are pushing toward the ball. Your arms lose their space and you have to stand up to make contact.',
    lowDrills: d('mirror'), highDrills: d('chair', 'bump'), draw: 'plumb-hip',
  },
  {
    id: 'd-impactposture', view: 'dtl', position: 'impact', label: 'Posture held', unit: '°', signed: true, range: [-9, 11], margin: 6, cap: 0.68, weight: 1, family: 'posture-down', source: 'guide', joints: [...SH, ...HIP],
    value: (c) => bendDTL(c, 'impact') - bendDTL(c, 'address'),
    about: 'How much of your setup bend you’ve kept at impact. Negative means you’ve stood up.',
    good: 'You’ve kept your spine angle into the ball.',
    low: 'You’re standing up through impact. Expect thin shots, heel strikes and blocks.',
    high: 'Your chest is diving toward the ball at impact.',
    lowDrills: d('chair', 'openImpact'), highDrills: d('headBack', 'feetTogether'), draw: 'spine',
  },
  {
    id: 'd-early', view: 'dtl', position: 'impact', label: 'Early extension', unit: 'in', range: [-4, 1.2], margin: 1.3, cap: 0.68, weight: 1.05, family: 'thrust', source: 'guide', joints: HIP,
    value: (c) => c.along(c.hip('address'), c.hip('impact')),
    about: 'How far your hips have moved toward the ball at impact compared with setup.',
    good: 'Your hips have kept their distance from the ball.',
    low: 'Your hips have moved well away from the ball.',
    high: 'Your hips have pushed toward the ball before impact. This is early extension, and it’s a common cause of thin and shanked shots.',
    lowDrills: d('mirror'), highDrills: d('chair', 'bump'), draw: 'plumb-hip',
  },
  {
    id: 'd-follow', view: 'dtl', position: 'follow', label: 'Posture held', unit: '°', signed: true, range: [-18, 14], margin: 9, cap: 0.6, weight: 0.45, family: 'posture-down', source: 'guide', joints: [...SH, ...HIP],
    value: (c) => bendDTL(c, 'follow') - bendDTL(c, 'address'),
    about: 'How much of your setup bend is left just after impact. Some rise is normal here.',
    good: 'You’re staying in your posture through the ball.',
    low: 'You’re springing up straight after impact.',
    high: 'You’re still bending down after impact, instead of turning up and through.',
    lowDrills: d('bothArms', 'chair'), highDrills: d('holdFinish'), draw: 'spine',
  },
  {
    id: 'd-balance', view: 'dtl', position: 'finish', label: 'Balance', unit: 'in', range: [-7, 7], margin: 3, cap: 0.62, weight: 0.5, family: 'finish', source: 'guide', joints: SH,
    value: (c) => c.along(c.pt('finish', 'LAn'), c.chest('finish')),
    about: 'Where your chest finishes over your lead foot. Positive is toward the ball side.',
    good: 'You finish stacked over your lead foot.',
    low: 'You’re falling back away from the ball at the finish.',
    high: 'You’re tipping toward the ball side at the finish.',
    lowDrills: d('holdFinish'), highDrills: d('holdFinish', 'feetTogether'), draw: 'plumb-foot',
  },
];

/**
 * A check with the targets for the club used. Most targets are the same for irons and driver;
 * where they differ, the check has a `driver` block that replaces them.
 */
const forDriver = new Map();
export function checkFor(id, club = 'iron') {
  const c = checkById[id];
  if (!c || club !== 'driver' || !c.driver) return c;
  if (!forDriver.has(id)) forDriver.set(id, { ...c, ...c.driver });
  return forDriver.get(id);
}
export const CLUBS = { iron: 'Iron', driver: 'Driver' };
export const checkById = Object.fromEntries(CHECKS.map((c) => [c.id, c]));

/** "2 in", "36°", "1.4×". Rounded to what one camera can honestly claim. */
/** Inches inside or outside, in words, for checks where a plus or minus wouldn't say much. */
const inOut = (v) => { const r = Math.round(Math.abs(v) * 2) / 2; return `${r}\u00a0in${r ? (v > 0 ? ' outside' : ' inside') : ''}`; };
export function formatValue(check, v) {
  if (check.unit === 'clock') return clock(v);
  if (check.aim) { const r = Math.round(Math.abs(v)); return r === 0 ? 'Square' : `${r}° ${v > 0 ? 'open' : 'closed'}`; }
  if (check.io) return inOut(v);
  const sign = check.signed || check.unit === 'in' ? (v > 0.24 ? '+' : v < -0.24 ? '−' : '') : v < -0.5 ? '−' : '';
  const a = Math.abs(v);
  if (check.unit === 'in') { const r = Math.round(a * 2) / 2; return `${r ? sign : ''}${r}\u00a0in`; }
  if (check.unit === '×') return `${v.toFixed(1)}×`;
  const r = Math.round(a);
  return `${r ? sign : ''}${r}${check.unit}`;
}
export function formatRange(check) {
  if (check.unit === 'clock') return `${clock(check.range[0])} to ${clock(check.range[1])}`;
  if (check.io) return `${inOut(check.range[0])} to ${inOut(check.range[1])}`;
  if (check.aim) return `within ${check.range[1]}° of parallel`;
  const n = (v) => (check.unit === '×' ? v.toFixed(1) : `${v < 0 ? '−' : ''}${Math.round(Math.abs(v) * (check.unit === 'in' ? 2 : 1)) / (check.unit === 'in' ? 2 : 1)}`);
  const u = check.unit === 'in' ? '\u00a0in' : check.unit; // no break before the unit
  if (check.unit === '°' && check.range[1] === 180) return `${n(check.range[0])}° or more`;
  if (check.highOnly) return `${n(check.range[1])}${u} or less`;
  return `${n(check.range[0])} to ${n(check.range[1])}${u}`;
}
const AT = { address: 'at address', takeaway: 'in the takeaway', backswing: 'in the backswing', top: 'at the top', transition: 'in transition', downswing: 'in the downswing', impact: 'at impact', follow: 'in the follow-through', finish: 'at the finish' };
/** A check with where it's read: "Hip sway at the top". Not repeated when the name already says it, like "Takeaway path". */
export const checkTitle = (check) => (check.unit === 'clock' || check.io || check.label.toLowerCase().startsWith(check.position) ? check.label : `${check.label} ${AT[check.position]}`);
/** Which way a distance points, in words. */
export function direction(check, v) {
  if (check.unit !== 'in' || check.io || Math.abs(v) < 0.25) return '';
  return check.view === 'face' ? (v > 0 ? 'toward the target' : 'away from the target') : v > 0 ? 'toward the ball' : 'away from the ball';
}
