export type ExploreCityCard = {
  cityId: string;
  cityName: string | null;
  coverImageKey: string | null;
  description: string | null;
};

export type ExploreWomenSafeCard = {
  id: string;
  name: string;
  cityName: string | null;
  coverUrl: string | null;
  hostLabel: string;
  homeTypeLabel: string;
  badge: string;
};

export type ExploreDiscoverCard = {
  id: string;
  name: string;
  cityName: string | null;
  placeName: string | null;
  hostNickname: string | null;
  coverUrl: string | null;
};

export type ExploreCityRef = {
  cityId: string;
  cityName: string | null;
};

export type ExploreLivingInCityCard = {
  imageKey: string;
  title: string;
  cityName: string;
  quote: string;
};

export type ExploreStoryCard = {
  imageKey: string;
  title: string;
  memberName: string;
  cityName: string;
  quote: string;
};

export type ExploreWeekendCard = {
  visible: boolean;
  title: string;
  readStory: string;
  text1: string | null;
  text2: string | null;
  departureCity: ExploreCityRef | null;
  arrivalCity: ExploreCityRef | null;
  livingDays: number | null;
};

export type ExploreFeedView = {
  header: { en: string; zh: string; subtitle: string };
  wantedCities: {
    visible: boolean;
    title: string;
    lead: string;
    showAll: boolean;
    items: ExploreCityCard[];
  };
  livingInCity: {
    visible: true;
    title: string;
    en: string;
    lead: string;
    readStory: string;
    item: ExploreLivingInCityCard | null;
  };
  stories: {
    visible: true;
    title: string;
    en: string;
    lead: string;
    readStory: string;
    stiry: ExploreStoryCard | null;
    weekend: ExploreWeekendCard | null;
  };
  weekend: ExploreWeekendCard;
  womenSafeHomes: {
    visible: boolean;
    title: string;
    lead: string;
    showAll: boolean;
    items: ExploreWomenSafeCard[];
  };
  discoverHomes: {
    visible: boolean;
    title: string;
    lead: readonly string[];
    showAll: boolean;
    items: ExploreDiscoverCard[];
  };
};

export type AdminExploreHome = {
  listingId: string;
  name: string;
  cityName: string | null;
  status: string;
};

export type AdminExploreWeekend = {
  text1: string;
  text2: string;
  departureCityId: string;
  departureCityName: string | null;
  arrivalCityId: string;
  arrivalCityName: string | null;
  livingDays: number | null;
};

export type AdminExploreFeedView = {
  published: boolean;
  homes: AdminExploreHome[];
  livingInCity: ExploreLivingInCityCard | null;
  stiry: ExploreStoryCard | null;
  weekend: AdminExploreWeekend | null;
};

export type StoredExploreWeekend = {
  text1: string;
  text2: string;
  departureCityId: string;
  arrivalCityId: string;
  livingDays: number;
};

export type StoredExploreFeed = {
  listingIds: string[];
  livingInCity: ExploreLivingInCityCard | null;
  stiry: ExploreStoryCard | null;
  weekend: StoredExploreWeekend | null;
};
