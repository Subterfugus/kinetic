// Quick log: one "+" button on every page that opens the common entry dialogs.
import {icon, modal} from './ui.js';
import {weightDialog, cardioDialog, wellbeingDialog} from './journal.js';
import {picker, startWorkout, withHistory} from './training.js';
import {openFocus} from './focus.js';
import {calorieDialog, quickFoods, logFood} from './nutrition-view.js';
import {suggestPanel, bindSuggest, entryDay, chosenMeal} from './meals-view.js';
import {dailyQuickItems, quickIcon, waterDialog, fastDialog} from './daily-view.js';

const quickLogItems = [
  ['calories', 'Calories', 'calories', 'Food or a meal, with optional macros'],
  ['weight', 'Weight', 'weight', 'Today’s weigh-in'],
  ['set', 'A set', 'training', 'Add an exercise to your workout'],
  ['walk', 'A walk or run', 'cardio', 'Any activity with a duration'],
  ['sleep', 'Sleep', 'time', 'Hours slept, steps and recovery'],
  ...dailyQuickItems
];

// Hidden during a live workout on Training, where the finish bar and focus mode take that space.
export function quickLogButton(C, page) {
  if ((page === 'training' && C.state.draft) || page === 'coach') return '';
  return `<button class="quick-log" data-action="quick-log" aria-label="Quick log" title="Quick log">${icon('plus')}</button>`;
}

export async function quickLog(C, kind) {
  const s = C.state;
  if (!kind) {
    const d = modal(
      'Quick log',
      `${C.aiFoodButton?.() || ''}<div class="quick-grid">${quickLogItems
        .filter(
          ([id]) =>
            (id !== 'sleep' || s.profile.trackWellbeing) &&
            (id !== 'water' || s.profile.trackWater) &&
            (id !== 'fast' || s.profile.trackFasting)
        )
        .map(
          ([id, label, ico, hint]) =>
            `<button type="button" class="quick-item" data-action="quick-log:${id}">${quickIcon(ico)}<span><strong>${label}</strong>` +
            `<small>${hint}</small></span></button>`
        )
        .join('')}</div>${suggestPanel(C, entryDay(C))}${quickFoods(C)}`,
      () => {},
      {focus: '.quick-item'}
    );
    d.querySelector('.modal-footer').remove();
    bindSuggest(d, C);
    return;
  }
  if (kind === 'calories') {
    calorieDialog(C, '', '', chosenMeal());
    return;
  }
  if (kind.startsWith('food:')) {
    const meal = chosenMeal();
    document.querySelector('#modal').close();
    await logFood(C, kind.slice(5), entryDay(C), 1, meal);
    return;
  }
  if (kind === 'weight') {
    weightDialog(C);
    return;
  }
  if (kind === 'walk') {
    cardioDialog(C);
    return;
  }
  if (kind === 'sleep') {
    wellbeingDialog(C);
    return;
  }
  if (kind === 'water') {
    waterDialog(C);
    return;
  }
  if (kind === 'fast') {
    fastDialog(C);
    return;
  }
  if (kind === 'set') {
    if (s.draft) {
      document.querySelector('#modal').close();
      location.hash = 'training';
      if (C.prefs.focusAuto && s.draft.exercises.length && !s.draft.editingId) openFocus(C);
      return;
    }
    picker(C, async exerciseId => {
      await startWorkout(C);
      C.state.draft.exercises.push(withHistory(C, exerciseId));
      await C.save('');
      if (C.prefs.focusAuto) openFocus(C);
    });
  }
}
