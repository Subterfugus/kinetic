// Welcome tour: shown once per device on first launch and on demand from Settings.
// Keep these steps in sync with the app: update them when a page or headline feature changes.
import {esc, icon} from './ui.js';
export const tourSteps = [
  {
    icon: 'check',
    title: 'Welcome to Kinetic',
    body: 'Log your training, food and body weight, and see what to do next. Your records stay on this device.',
    points: []
  },
  {
    icon: 'overview',
    title: 'Today',
    body: 'Your day at a glance.',
    points: [
      'The muscles you trained in the last 7 days',
      'Your next workout: today’s scheduled routine, your program’s next session or a suggestion',
      'Calories, protein and your latest weight',
      'Quick log (the + button, or the top of the sidebar on a wide screen) adds calories, weight, a set or an activity from any page'
    ]
  },
  {
    icon: 'training',
    title: 'Training',
    body: 'Where you log workouts.',
    points: [
      'A suggested workout built from what you trained this week and the equipment you have',
      'Focus mode shows one set at a time. Open History to see your last five sessions for that exercise',
      'Ticking a set starts the rest timer. Only ticked sets are saved',
      'Equipment today previews swaps and set changes before you apply them',
      'Kinetic suggests more weight or reps when you have earned them, and you decide',
      'Warm-up sets in one tap',
      'A set that beats your best weight, reps or time is marked as a record, and each finished workout gets a summary you can share as an image'
    ]
  },
  {
    icon: 'anatomy',
    title: 'Muscle atlas',
    body: 'Tap any muscle to see what trains it and how much you have done.',
    points: [
      'Pinch or use + and − to zoom, drag to move. With a keyboard: arrow keys, + and −',
      'Switch the overlay between this week’s sets, recent activity and one exercise',
      'The same map appears on Today, in workouts, programs and every exercise'
    ]
  },
  {
    icon: 'plan',
    title: 'Plan',
    body: 'Decide what you will do before you get to the gym.',
    points: [
      'A recommended program matched to your days, goal and equipment, with targets that rise as you improve',
      'Schedule a recovery week and adjust how many sets you do and how much weight you lift',
      'Schedule your own routines and follow completion in the weekly report'
    ]
  },
  {
    icon: 'coach',
    title: 'Coach',
    body: 'The optional AI coach is in the bottom bar. Choose a connection in Coach settings.',
    points: [
      'Ask about training, food or progress. Each message sends a summary of your journal to your chosen provider, so answers use your numbers',
      'It can build a workout or program, plan meals, suggest targets, and draw charts and muscle maps in the chat. Nothing changes in your journal until you press a button on its card',
      'Send a meal photo for a calorie estimate with a range. In a study, the better AI models’ photo estimates were off by about a third on average, so check the numbers before logging',
      'Your sign-in, key and chats stay on this device, locked with your passphrase if you set one, and aren’t in backups'
    ]
  },
  {
    icon: 'progress',
    title: 'Track',
    body: 'Body, Calories, Cardio, Progress and Goals.',
    points: [
      'Body: weigh-ins, measurements, body-fat readings and progress photos',
      'Calories: daily totals with optional protein, carbs, fat and fiber, meals with protein per meal, My foods for regular meals, and a target that follows your weight and goal',
      'Cardio: activities, plus optional sleep and recovery logs',
      'Progress: body weight, weight lifted, each exercise’s best set and estimated max, calories, and sets per muscle over time, with a training calendar and the year in review',
      'Compare two workouts or open the weekly report to see progress and missed sessions',
      'Goals: lift, weight, run and habit targets with progress'
    ]
  },
  {
    icon: 'exercises',
    title: 'Library',
    body: 'Exercises and Sources.',
    points: [
      'Nearly 200 exercises with technique notes, a muscle map and ranked substitutes; search tolerates small typos',
      'Sources: the research behind every number the app shows'
    ]
  },
  {
    icon: 'settings',
    title: 'Settings and backups',
    body: 'Units, goal, equipment and rep range live in Settings and save as you change them. Settings → App and updates runs this tour or the first-time setup again. Your journal lives on this device. Export a backup regularly and use Verify backup to check the file. Recovery points keep up to three local copies before major changes. You can lock your journal and these copies with a passphrase.',
    points: ['Once a day Kinetic checks for a newer version. You decide when to update.']
  }
];
export function startTour(C, index = 0) {
  const d = document.querySelector('#modal'),
    last = tourSteps.length - 1;
  // On a touch screen the tour opens with the focus on its title, so nothing wears a focus ring before the first tap.
  let opening = true;
  const paint = i => {
    const s = tourSteps[i];
    d.setAttribute('aria-labelledby', 'modal-title');
    d.innerHTML =
      `<div class="modal-header"><h2 id="modal-title" tabindex="-1">Welcome tour</h2>` +
      `<button type="button" class="btn ghost small" data-tour="close" aria-label="Close tour">${icon('close')}</button></div>` +
      `<div class="modal-body tour"><div class="tour-icon">${icon(s.icon)}</div><h3>${esc(s.title)}</h3>` +
      `<p>${esc(s.body)}</p>${
        s.points.length ? `<ul class="detail-list">${s.points.map(p => `<li>${esc(p)}</li>`).join('')}</ul>` : ''
      }<div class="tour-dots" role="img" aria-label="Step ${i + 1} of ${tourSteps.length}">${tourSteps
        .map((_, n) => `<i class="${n === i ? 'on' : ''}"></i>`)
        .join('')}</div><div class="modal-footer">${
        i === 0
          ? '<button type="button" class="btn" data-tour="close">Skip</button>'
          : '<button type="button" class="btn" data-tour="back">Back</button>'
      }${
        i === last
          ? '<button type="button" class="btn" data-tour="settings">Open Settings</button><button type="button" class="btn primary" data-tour="close">Done</button>'
          : '<button type="button" class="btn primary" data-tour="next">Next</button>'
      }</div></div>`;
    d.querySelectorAll('[data-tour]').forEach(
      b =>
        (b.onclick = () => {
          const a = b.dataset.tour;
          if (a === 'next') paint(i + 1);
          else if (a === 'back') paint(i - 1);
          else {
            d.close();
            if (a === 'settings') location.hash = 'settings';
          }
        })
    );
    (opening && matchMedia('(pointer:coarse)').matches ? d.querySelector('#modal-title') : d.querySelector('.btn.primary')).focus({
      preventScroll: true
    });
    opening = false;
  };
  C.setPref('tourSeen', true);
  d.onclose = () => document.querySelector('#main')?.focus({preventScroll: true});
  /* Opened before it is drawn: a closed dialog takes no focus, and showModal() would then pick the X. */ d.innerHTML = '';
  if (!d.open) d.showModal();
  paint(Math.min(Math.max(index, 0), last));
}
