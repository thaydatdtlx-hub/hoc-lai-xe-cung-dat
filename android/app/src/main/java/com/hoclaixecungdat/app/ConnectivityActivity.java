package com.hoclaixecungdat.app;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.Uri;
import android.os.Bundle;
import android.view.Gravity;
import android.view.ViewGroup;
import android.widget.Button;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import com.google.androidbrowserhelper.trusted.LauncherActivity;

/** A native first-launch offline screen; the live site still owns all account data. */
public final class ConnectivityActivity extends Activity {
    private static final String START = "https://www.hoclaixecungdat.com/?login=1";
    private boolean opening;

    @Override public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        openOrShowOffline();
    }

    @Override protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        opening = false;
        openOrShowOffline();
    }

    private boolean connected() {
        try {
            ConnectivityManager cm = (ConnectivityManager) getSystemService(CONNECTIVITY_SERVICE);
            Network network = cm == null ? null : cm.getActiveNetwork();
            NetworkCapabilities caps = network == null ? null : cm.getNetworkCapabilities(network);
            return caps != null && caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET);
        } catch (RuntimeException unavailable) {
            // Capability inspection can be unavailable on a restricted device.
            // Let the browser / website service worker handle the network instead.
            return true;
        }
    }

    private Uri requestedUrl() {
        Uri u = getIntent() == null ? null : getIntent().getData();
        if (u == null || !"https".equalsIgnoreCase(u.getScheme())
                || !"www.hoclaixecungdat.com".equalsIgnoreCase(u.getHost())
                || u.getUserInfo() != null || (u.getPort() != -1 && u.getPort() != 443)) {
            return Uri.parse(START);
        }
        return u;
    }

    private void openOrShowOffline() {
        if (opening) return;
        if (!connected()) { showOffline(); return; }
        opening = true;
        try {
            Intent launch = new Intent(Intent.ACTION_VIEW, requestedUrl(), this, LauncherActivity.class);
            startActivity(launch);
            finish();
        } catch (RuntimeException error) {
            opening = false;
            showUnavailable();
        }
    }

    private int dp(int value) { return Math.round(value * getResources().getDisplayMetrics().density); }

    private void showOffline() { showMessage("Đang mất kết nối mạng", "Kiểm tra Wi-Fi hoặc 4G/5G, rồi thử lại. Phiên đăng nhập đã lưu vẫn được giữ."); }
    private void showUnavailable() { showMessage("Chưa mở được ứng dụng", "Hãy kiểm tra kết nối mạng và trình duyệt Android, rồi thử lại."); }

    private void showMessage(String title, String detail) {
        ScrollView scroll = new ScrollView(this);
        scroll.setFillViewport(true);
        scroll.setBackgroundColor(Color.rgb(239, 246, 252));
        LinearLayout outer = new LinearLayout(this);
        outer.setGravity(Gravity.CENTER);
        outer.setPadding(dp(24), dp(36), dp(24), dp(36));
        outer.setOrientation(LinearLayout.VERTICAL);
        scroll.addView(outer, new ScrollView.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        LinearLayout card = new LinearLayout(this);
        card.setGravity(Gravity.CENTER);
        card.setOrientation(LinearLayout.VERTICAL);
        card.setPadding(dp(24), dp(30), dp(24), dp(28));
        GradientDrawable background = new GradientDrawable();
        background.setColor(Color.WHITE);
        background.setCornerRadius(dp(24));
        background.setStroke(dp(1), Color.rgb(213, 228, 241));
        card.setBackground(background);
        outer.addView(card, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        ImageView icon = new ImageView(this);
        icon.setImageResource(R.drawable.app_icon);
        icon.setContentDescription("HỌC LÁI XE CÙNG ĐẠT");
        card.addView(icon, new LinearLayout.LayoutParams(dp(88), dp(88)));
        TextView heading = new TextView(this);
        heading.setText(title);
        heading.setTextSize(24);
        heading.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        heading.setTextColor(Color.rgb(21, 54, 83));
        heading.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams headingParams = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        headingParams.topMargin = dp(20);
        card.addView(heading, headingParams);
        TextView text = new TextView(this);
        text.setText(detail);
        text.setTextSize(15);
        text.setLineSpacing(dp(3), 1f);
        text.setGravity(Gravity.CENTER);
        text.setTextColor(Color.rgb(72, 100, 125));
        LinearLayout.LayoutParams textParams = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        textParams.topMargin = dp(12);
        card.addView(text, textParams);
        Button retry = new Button(this);
        retry.setText("Thử kết nối lại");
        retry.setAllCaps(false);
        retry.setTextColor(Color.WHITE);
        retry.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        GradientDrawable button = new GradientDrawable();
        button.setColor(Color.rgb(22, 103, 202));
        button.setCornerRadius(dp(12));
        retry.setBackground(button);
        LinearLayout.LayoutParams retryParams = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(50));
        retryParams.topMargin = dp(24);
        retry.setOnClickListener(v -> openOrShowOffline());
        card.addView(retry, retryParams);
        setContentView(scroll);
    }
}
