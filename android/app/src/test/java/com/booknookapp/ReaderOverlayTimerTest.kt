package com.booknookapp

import org.junit.Assert.*
import org.junit.Test

class ReaderOverlayTimerTest {
    private class Clock {
        var now=0L
        val tasks=mutableMapOf<Runnable,Long>()
        val visible=mutableListOf<Boolean>()
        val timer=ReaderOverlayTimer({task,delay->tasks[task]=now+delay},{tasks.remove(it);Unit},{visible.add(it)})
        fun advance(ms:Long){now+=ms;tasks.filterValues{it<=now}.keys.toList().forEach{tasks.remove(it);it.run()}}
    }
    @Test fun tapAndInactivity(){val c=Clock();c.timer.show();assertTrue(c.timer.visible);c.timer.toggle();assertFalse(c.timer.visible);c.timer.toggle();assertTrue(c.timer.visible);c.advance(3499);assertTrue(c.timer.visible);c.advance(1);assertFalse(c.timer.visible)}
    @Test fun interactionResetsAndHoldingWaits(){val c=Clock();c.timer.show();c.advance(3000);c.timer.interact();c.advance(3000);assertTrue(c.timer.visible);c.timer.hold();c.timer.interact();c.advance(10000);assertTrue(c.timer.visible);c.timer.release();c.advance(3500);assertFalse(c.timer.visible)}
    @Test fun closingCancelsCallbacks(){val c=Clock();c.timer.show();c.timer.dispose();c.advance(5000);c.timer.toggle();assertEquals(listOf(true),c.visible);assertTrue(c.tasks.isEmpty())}
    @Test fun dialogPinSurvivesControlRelease(){val c=Clock();c.timer.show();c.timer.pin(true);c.timer.hold();c.timer.release();c.timer.toggle();c.advance(20000);assertTrue(c.timer.visible);c.timer.hold();c.timer.pin(false);c.advance(3499);assertTrue(c.timer.visible);c.advance(1);assertFalse(c.timer.visible)}

}
