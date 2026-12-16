package com.booknookapp

import org.junit.Test
import org.junit.Assert.*

class AudioPolicyTest {
    @Test fun checkpointsAndFifteenSecondSeeksStayWithinKnownDuration() {
        assertEquals(0L,AudioPolicy.skip(5_000,-15_000,60_000))
        assertEquals(60_000L,AudioPolicy.skip(55_000,15_000,60_000))
        assertEquals(45_000L,AudioPolicy.skip(30_000,15_000,null))
        assertEquals(0L,AudioPolicy.position(-1,null));assertEquals(60_000L,AudioPolicy.position(90_000,60_000))
        assertEquals(10_000L,AudioPolicy.CHECKPOINT_MS)
    }
    @Test fun onlySupportedSpeedAndSleepChoicesAreOffered() {
        assertEquals(setOf(.75f,1f,1.25f,1.5f,1.75f,2f),AudioPolicy.speeds)
        for(minutes in listOf(0,15,30,45,60))assertTrue(AudioPolicy.sleep(minutes))
        for(minutes in listOf(-1,1,90))assertFalse(AudioPolicy.sleep(minutes))
    }
    @Test fun productPackagesRequireCapabilityAndSyntheticDiagnosticCannotEnableAudio() {
        assertTrue(AudioPolicy.enabled(true,"com.booknookapp.homolog"));assertTrue(AudioPolicy.enabled(true,"com.booknookapp.dev"))
        assertTrue(AudioPolicy.enabled(true,"com.booknookapp"))
        assertFalse(AudioPolicy.enabled(false,"com.booknookapp"))
        for(pkg in listOf("com.booknookapp.restoretest","other"))assertFalse(AudioPolicy.enabled(true,pkg))
        assertFalse(AudioPolicy.enabled(false,"com.booknookapp.homolog"))
    }
}
