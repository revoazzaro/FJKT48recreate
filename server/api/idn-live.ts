export default defineEventHandler(async (event) => {
  const PAGE_SIZE = 12;
  const MAX_PAGES = 10;
  const data: any[] = [];
  const seenSlugs = new Set<string>();

  const query = `
    query GetLivestream($category: String, $page: Int){
      getLivestreams(category: $category, page: $page){
        slug
        title
        image_url
        view_count
        playback_url
        room_identifier
        status
        scheduled_at
        live_at
        live_type
        category {
          name
          slug
        }
        creator{
          name
          username
          uuid
          avatar
        }
      }
    }
  `;

  try {
    for (let page = 1; page <= MAX_PAGES; page++) {
      const response: any = await $fetch("https://api.idn.app/graphql", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/110.0.0.0 Safari/537.36",
        },
        body: {
          operationName: "GetLivestream",
          query,
          variables: {
            page,
            category: "idol",
          },
        },
      });

      const pageData = response?.data?.getLivestreams;

      if (!Array.isArray(pageData) || pageData.length === 0) {
        break;
      }

      for (const item of pageData) {
        if (item.slug && !seenSlugs.has(item.slug)) {
          seenSlugs.add(item.slug);
          data.push(item);
        }
      }

      if (pageData.length < PAGE_SIZE) {
        break;
      }
    }

    const jkt48Lives = data
      .filter((i: any) => {
        const username = i.creator?.username?.toLowerCase() || "";
        const name = i.creator?.name?.toLowerCase() || "";
        return username.includes("jkt48") || name.includes("jkt48");
      })
      .map((i: any) => {
        return {
          platform: "idn",
          user: {
            id: i.creator?.uuid,
            name: i.creator?.name,
            username: i.creator?.username,
            avatar: i.creator?.avatar || "",
          },
          image: i.image_url,
          stream_url: i.playback_url,
          title: i.title ? i.title.trim() : "-",
          slug: i.slug,
          view_count: i.view_count,
          live_at: i.live_at ? new Date(i.live_at).toISOString() : null,
        };
      });

    return {
      status: true,
      live_count: jkt48Lives.length,
      data: jkt48Lives,
    };
  } catch (error: any) {
    console.error("Detail Error Terjadi di Server:", {
      message: error.message,
      statusCode: error.statusCode || error.status,
      responseData: error.data,
    });

    return createError({
      statusCode: 500,
      statusMessage: `Gagal mengambil data Live IDN: ${error.message}`,
    });
  }
});
