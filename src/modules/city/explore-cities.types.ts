export type ExploreCityCard = {
  cityId: string;
  cityName: string | null;
  coverImageKey: string | null;
  description: string | null;
};

export type ExploreCitiesView = {
  searchPlaceholder: string;
  featured: {
    visible: boolean;
    title: string;
    lead: string;
    en: string;
    season: string;
    find: string;
    items: ExploreCityCard[];
  };
  cities: {
    visible: boolean;
    title: string;
    more: string;
    items: ExploreCityCard[];
  };
};
