import { fetchEpisodeById, fetchPodcastById } from "@/lib/data";
import EpisodeSummarize from "@/components/episode/EpisodeSummarize";
import EpisodeComments from "@/components/episode/EpisodeComments";
import ShowNotes from "@/components/episode/ShowNotes";
import RelatedEpisodes from "@/components/episode/RelatedEpisodes";
import EpisodeDeepDive from "@/components/episode/EpisodeDeepDive";
import { notFound } from "next/navigation";
import { Metadata } from "next";

type Props = {
  params: Promise<{ id: string }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const episode = await fetchEpisodeById(id);

  // detail 接口在单集不存在时返回 200 + {userState:null}（truthy 空对象），按主键判空
  if (!episode?.episodeid) {
    notFound();
  }

  const podcastTitle = episode.podcast?.title || "远路播客";
  const rawDescription = (episode.description || "").trim();
  const baseDescription = rawDescription
    ? rawDescription.length > 130
      ? `${rawDescription.slice(0, 130)}...`
      : rawDescription
    : `${episode.title} - ${podcastTitle}`;
  const seoDescription = `${baseDescription}｜远路播客英语双语字幕精听与听写`;
  const canonicalUrl = `https://www.wxkzd.com/episode/${episode.episodeid}`;

  return {
    title: `${episode.title} | ${podcastTitle}`,
    description: seoDescription,
    alternates: {
      canonical: canonicalUrl,
    },
    openGraph: {
      title: episode.title,
      description: seoDescription,
      url: canonicalUrl,
      images: episode.coverUrl ? [episode.coverUrl] : [],
      type: "article",
      // [P1-4] 专享剧集对无权限用户已剥离直链，空值不再写入元信息
      ...(episode.audioUrl ? { audio: episode.audioUrl } : {}),
    },
  };
}

export default async function EpisodePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const episode = await fetchEpisodeById(id);

  // detail 接口在单集不存在时返回 200 + {userState:null}（truthy 空对象），
  // 必须按业务主键判空，否则下方取 podcastid 会以 500 方式崩溃
  if (!episode?.episodeid) {
    notFound();
  }
  const podcast = await fetchPodcastById(episode.podcastid);

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "PodcastEpisode",
    name: episode.title,
    description: episode.description,
    image: episode.coverUrl,
    datePublished: episode.publishAt,
    timeRequired: `PT${Math.floor(episode.duration / 60)}M`,
    // [P1-4] 专享剧集无权限时直链已剥离，不输出 associatedMedia，避免空直链入库搜索引擎
    ...(episode.audioUrl
      ? {
          associatedMedia: {
            "@type": "MediaObject",
            contentUrl: episode.audioUrl,
          },
        }
      : {}),
    partOfSeries: {
      "@type": "PodcastSeries",
      name: episode.podcast?.title,
      url: `https://www.wxkzd.com/podcast/${episode.podcast?.podcastid}`,
    },
  };

  return (
    <div className="min-h-screen bg-ink-50 dark:bg-ink-950 transition-colors duration-300">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />

      <main className="max-w-[1280px] mx-auto px-4 sm:px-6 md:px-10 pt-8 md:pt-12 pb-32">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12">
          {/* --- Left Column: Main Content (mobile & tablet: 12/12, desktop: 8/12) --- */}
          <div className="lg:col-span-8 flex flex-col gap-12 min-w-0">
            {/* Hero Section: EpisodeSummarize handles Player + Title + Meta */}
            <EpisodeSummarize episode={episode} />

            {/* Show Notes */}
            <ShowNotes episode={episode} />

            {/* [P3-i②] AI 深度精讲（PRO 专属，免费锁定承接） */}
            <EpisodeDeepDive
              key={episode.episodeid}
              episodeid={episode.episodeid}
              episodeTitle={episode.title}
              audioUrl={episode.audioUrl}
            />

            {/* Discussion Module */}
            <section className="rounded-2xl flex flex-col gap-8">
              <h2 className="text-2xl font-bold text-ink-900 dark:text-ink-50">
                互动讨论
              </h2>
              <EpisodeComments episodeId={episode.episodeid} />
            </section>
          </div>

          {/* --- Right Column: Sidebar (mobile & tablet: 12/12, desktop: 4/12) --- */}
          <aside className="lg:col-span-4">
            <div className="lg:sticky lg:top-24 self-start">
              <RelatedEpisodes
                podcast={podcast}
                currentId={episode.episodeid}
              />
            </div>
          </aside>
        </div>
      </main>
    </div>
  );
}
