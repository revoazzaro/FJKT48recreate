<script setup lang="ts">
const config = useRuntimeConfig();
const isSubscribed = ref(false);
const isLoading = ref(false);

function urlBase64ToUint8Array(base64String: string) {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

onMounted(async () => {
  if (!("serviceWorker" in navigator) || !("PushManager" in window)) return;
  const reg = await navigator.serviceWorker.register("/sw.js");
  const existingSub = await reg.pushManager.getSubscription();
  isSubscribed.value = Boolean(existingSub);
});

async function toggleNotification() {
  if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
    alert("Browser kamu tidak mendukung Web Push Notification.");
    return;
  }

  isLoading.value = true;
  try {
    const reg = await navigator.serviceWorker.register("/sw.js");

    if (isSubscribed.value) {
      const existingSub = await reg.pushManager.getSubscription();
      if (existingSub) {
        await $fetch("/api/push/unsubscribe", {
          method: "POST",
          body: { endpoint: existingSub.endpoint },
        });
        await existingSub.unsubscribe();
      }
      isSubscribed.value = false;
    } else {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        alert("Izin notifikasi ditolak di pengaturan browser.");
        return;
      }

      const newSub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(
          config.public.vapidPublicKey,
        ),
      });

      await $fetch("/api/push/subscribe", {
        method: "POST",
        body: newSub.toJSON(),
      });

      isSubscribed.value = true;
    }
  } catch (error) {
    console.error("Gagal mengubah status notifikasi:", error);
    alert("Terjadi kesalahan saat mengatur notifikasi.");
  } finally {
    isLoading.value = false;
  }
}
</script>

<template>
  <button
    :disabled="isLoading"
    @click="toggleNotification"
    :class="[
      'inline-flex fixed bottom-3 right-3 items-center justify-center z-50 gap-2 px-4 py-2 rounded-lg text-sm font-semibold transition-colors',
      isSubscribed
        ? 'bg-gray-100 text-gray-800 hover:bg-gray-200 hidden'
        : 'bg-primary text-white hover:opacity-90',
    ]"
  >
    <Icon
      :name="isSubscribed ? 'mdi:bell-ring' : 'mdi:bell-outline'"
      class="text-lg"
    />
    <span>{{
      isLoading
        ? "Memproses..."
        : isSubscribed
          ? "Notifikasi Aktif"
          : "Ingatkan Saat Live"
    }}</span>
  </button>
</template>
