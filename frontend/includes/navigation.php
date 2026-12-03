<?php
$destinations = [
    'dashboard' => ['Household', 'Home', 'M3 11 12 3l9 8v10h-6v-7H9v7H3z'],
    'profile' => ['Documents', 'Files', 'M3 6h7l2 3h9v11H3z'],
    'timeline' => ['Timeline', 'Tests', 'M3 4v16h18 M6 15l4-5 4 2 6-7'],
    'medicines' => ['Medicines', 'Meds', 'M5 12l7-7a5 5 0 0 1 7 7l-7 7a5 5 0 0 1-7-7z M8 9l7 7'],
    'ai-assistant' => ['Record assistant', 'Ask', 'M4 4h16v13H9l-5 4z M8 9h8 M8 12h5'],
];
$active = isset($destinations[$page]) ? $page : 'profile';
?>
<nav aria-label="Your workspace">
  <p class="eyebrow">Your workspace</p>
  <?php foreach ($destinations as $slug => [$label, $short, $icon]): ?>
  <a href="<?= htmlspecialchars(somoy_page_url($slug, $slug !== 'dashboard' && $id !== '' ? ['id' => $id] : []), ENT_QUOTES, 'UTF-8') ?>" <?= $slug === $active ? 'aria-current="location"' : '' ?>>
    <svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="<?= $icon ?>"/></svg>
    <span class="long-label"><?= $label ?></span><span class="short-label" aria-label="<?= $label ?>"><?= $short ?></span>
  </a>
  <?php endforeach ?>
</nav>
