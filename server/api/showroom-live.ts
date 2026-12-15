export default defineEventHandler(async (event) => {
  try {
    const response: any = await $fetch("https://www.showroom-live.com/api/live/onlives", {
      method: "GET",
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/110.0.0.0 Safari/537.36',
      }
    });

    const allLives: any[] = [];
    if (response?.onlives) {
      for (const genre of response.onlives) {
        if (genre.lives && Array.isArray(genre.lives)) {
          allLives.push(...genre.lives);
        }
      }
    }

    if (allLives.length === 0) {
      return { status: true, live_count: 0, data: [] };
    }

    const seenRoomIds = new Set<number>();

    const jkt48Lives = allLives
      .filter((room: any) => {
        const roomUrlKey = room.room_url_key?.toLowerCase() || '';
        const mainName = room.main_name?.toLowerCase() || '';
        
        const isJKT48 = roomUrlKey.includes('jkt48') || mainName.includes('jkt48');
        
        const isDuplicate = seenRoomIds.has(room.room_id);

        if (isJKT48 && !isDuplicate) {
          seenRoomIds.add(room.room_id);
          return true;
        }

        return false;
      })
      .map((room: any) => {
        const streamUrl = room.streaming_url_list?.[0]?.url || '';

        return {
          platform: 'showroom',
          user: {
            id: String(room.room_id),
            name: room.main_name,
            username: room.room_url_key,
            avatar: room.image_square || room.image,
          },
          image: room.image,
          stream_url: streamUrl,
          title: room.liver_theme_title || `${room.main_name}`,
          slug: room.room_url_key,
          view_count: room.view_num || 0,
          live_at: room.started_at ? new Date(room.started_at * 1000).toISOString() : null,
        };
      });

    return {
      status: true,
      live_count: jkt48Lives.length,
      data: jkt48Lives
    };

  } catch (error: any) {
    console.error("Detail Error Terjadi di Server Showroom:", {
      message: error.message,
      statusCode: error.statusCode || error.status,
      responseData: error.data
    });

    return createError({
      statusCode: 500,
      statusMessage: `Gagal mengambil data Live Showroom: ${error.message}`,
    });
  }
});