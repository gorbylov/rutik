<script lang="ts">
	// Ключ події для дій сервера й те, що людина бачить: якщо графік тим часом змінили, той самий ключ означає іншу годину.
	import type { Occurrence } from '#lib/health/types.ts';

	let { of }: { of: Occurrence } = $props();
</script>

<input type="hidden" name="seriesId" value={of.seriesId} />
<input type="hidden" name="keyDate" value={of.keyDate} />
<input type="hidden" name="keyIdx" value={of.keyIdx} />
<input type="hidden" name="seenDate" value={of.date} />
<input type="hidden" name="seenTime" value={of.time ?? ''} />
