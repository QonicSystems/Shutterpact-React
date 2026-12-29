package com.shutterpact.studio;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;
import static org.junit.Assert.assertFalse;
import android.content.Context;
import android.graphics.drawable.AdaptiveIconDrawable;
import android.security.NetworkSecurityPolicy;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import java.io.InputStream;
import org.junit.Test;
import org.junit.runner.RunWith;

@RunWith(AndroidJUnit4.class)
public class StudioPackageTest {
    @Test
    public void packageContainsOfflineShell() throws Exception {
        Context app = InstrumentationRegistry.getInstrumentation().getTargetContext();
        assertEquals("com.shutterpact.studio", app.getPackageName());
        assertEquals("ShutterPact", app.getApplicationInfo().loadLabel(app.getPackageManager()).toString());
        assertTrue(app.getApplicationInfo().loadIcon(app.getPackageManager()) instanceof AdaptiveIconDrawable);
        for (String asset : new String[]{"index.html", "images/brand.svg", "images/brand-stacked.svg", "icon-192.png"}) {
            try (InputStream stream = app.getAssets().open("public/" + asset)) {
                assertTrue(asset, stream.read() >= 0);
            }
        }
    }

    @Test
    public void localHttpIsRestrictedToTheEmulatorLoopback() {
        NetworkSecurityPolicy policy = NetworkSecurityPolicy.getInstance();
        assertTrue(policy.isCleartextTrafficPermitted("localhost"));
        assertFalse(policy.isCleartextTrafficPermitted("example.org"));
        assertFalse(policy.isCleartextTrafficPermitted("subdomain.localhost"));
    }
}
