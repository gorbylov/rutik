<svelte:head>
	<title>Правила · Рутік</title>
</svelte:head>

<div class="topbar">
	<a class="link label" href="/alone">← Назад</a>
	<h1 class="action">Правила</h1>
</div>

<div class="card">
	<div class="label leaf">Спокійна: можна далі</div>
	<ul class="body">
		<li>• Лягає, відпочиває, спить</li>
		<li>• Нюхає, п'є, тиняється без поспіху</li>
		<li>• Гризе іграшку, їсть з конга</li>
		<li>• Один короткий звук і одразу затихла</li>
	</ul>
</div>
<div class="card">
	<div class="label late">Стрес: вихід невдалий</div>
	<ul class="body">
		<li>• Гавкіт або скавчання довше 2 с</li>
		<li>• Ходить колами, сидить під дверима понад 30 с</li>
		<li>• Дряпає двері, гризе речі біля виходу</li>
		<li>• Слина, важке дихання, тремтіння</li>
	</ul>
</div>
<div class="card">
	<div class="label muted">Не робіть</div>
	<ul class="body">
		<li>• Не карайте за гавкіт чи погризені речі</li>
		<li>• Жодних нашийників проти гавкання</li>
		<li>• Не «хай погавкає і звикне»</li>
		<li>• Не закривайте в клітці, якщо вона її не любить</li>
		<li>• Заспокійливі лише через ветеринара</li>
	</ul>
</div>
<div class="note">
	<div class="label late">Червоні прапорці: до ветеринара або поведінківця</div>
	<ul class="body">
		<li>• Ранить себе: кігті, кров на лапах чи яснах</li>
		<li>• Гризе двері, раму, підвіконня</li>
		<li>• Ходить у туалет удома лише коли сама</li>
		<li>• Не витримує навіть кількох секунд</li>
		<li>• Немає прогресу 2–3 тижні</li>
	</ul>
</div>

<style>
	h1 { margin: 0; }
	ul { list-style: none; margin: 0; padding: 0; }
	li { padding: 2px 0; }
	.card { background: var(--surface); border-radius: var(--radius-md); padding: var(--space-3) var(--space-4); display: flex; flex-direction: column; gap: var(--space-2); }
	.note { border: 2px solid var(--late); border-radius: var(--radius-md); padding: var(--space-3) var(--space-4); display: flex; flex-direction: column; gap: var(--space-2); }
	.leaf { color: var(--leaf); }
	.late { color: var(--late); }
</style>
