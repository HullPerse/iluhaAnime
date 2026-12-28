export interface LabShelfCharacter {
  id: number;
  name: string;
  imageUrl: string;
  owned: boolean;
}

export interface LabShelfItem {
  id: number;
  title: string;
  cover: string;
  characters: LabShelfCharacter[];
}
