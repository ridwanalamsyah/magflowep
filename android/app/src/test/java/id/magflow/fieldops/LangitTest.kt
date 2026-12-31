package id.magflow.fieldops

import id.magflow.fieldops.ui.komponen.Langit
import org.junit.Assert.assertEquals
import org.junit.Test

class LangitTest {
    @Test
    fun `langit mengikuti jam`() {
        val harap = mapOf(0 to Langit.MALAM, 4 to Langit.MALAM, 5 to Langit.PAGI, 7 to Langit.PAGI, 8 to Langit.SIANG, 15 to Langit.SIANG, 16 to Langit.SORE, 17 to Langit.SORE, 18 to Langit.MALAM, 23 to Langit.MALAM)
        harap.forEach { (jam, langit) -> assertEquals("jam $jam", langit, Langit.pada(jam)) }
    }
}
