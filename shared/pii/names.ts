const MALE = `Adam Adrian Albert Aleksander Andrzej Antoni Artur Bartłomiej Bartosz Bogdan Bolesław Borys Cezary Czesław Damian Daniel Dariusz Dawid Dominik Edward Emil Eryk Eugeniusz Filip Franciszek Gabriel Grzegorz Henryk Hubert Ignacy Igor Ireneusz Jacek Jakub Jan Janusz Jarosław Jerzy Józef Julian Kacper Kamil Karol Kazimierz Konrad Kornel Krystian Krzysztof Lech Leon Leszek Lucjan Ludwik Łukasz Maciej Marcin Marek Marian Mariusz Mateusz Maksymilian Michał Mikołaj Mirosław Norbert Olaf Oskar Patryk Paweł Piotr Przemysław Radosław Rafał Robert Roman Ryszard Sebastian Sławomir Stanisław Stefan Szymon Tadeusz Tomasz Waldemar Wiesław Wiktor Wincenty Witold Władysław Wojciech Zbigniew Zdzisław Zygmunt`;

const FEMALE = `Agnieszka Aleksandra Alicja Alina Aneta Anna Barbara Beata Bożena Danuta Daria Dominika Dorota Edyta Elżbieta Emilia Ewa Ewelina Gabriela Grażyna Halina Hanna Helena Ilona Irena Iwona Izabela Jadwiga Jagoda Janina Joanna Jolanta Julia Justyna Kamila Karolina Katarzyna Kinga Klaudia Krystyna Lidia Liliana Lucyna Magdalena Maja Małgorzata Maria Marta Martyna Marzena Milena Mirosława Monika Natalia Nina Oliwia Olga Patrycja Paulina Renata Sandra Stanisława Sylwia Teresa Urszula Wanda Weronika Wiktoria Zofia Zuzanna`;

const ENGLISH = `John James Michael David William Richard Thomas Peter Paul Mark Mary Sarah Emma Laura Jennifer Elizabeth Susan Karen Lisa Jessica Emily Olivia Sophia Alex Chris Matthew Andrew Steven Kevin Brian George Edward Jason Jeffrey Ryan Jacob Nicholas Eric Jonathan Stephen Larry Justin Scott Brandon Benjamin Samuel Gregory Patrick Jack Dennis Jerry Tyler Aaron Henry Douglas Nathan Adam Zachary Kyle Walter Harold Ethan Jeremy Carl Keith Roger Gerald Christian Terry Sean Arthur Austin Noah Lawrence Jesse Joe Bryan Billy Jordan Albert Dylan Bruce Willie Gabriel Alan Juan Logan Wayne Ralph Roy Eugene Randy Vincent Russell Louis Philip Bobby Johnny Bradley Patricia Linda Barbara Nancy Margaret Sandra Ashley Kimberly Donna Carol Michelle Amanda Melissa Deborah Stephanie Rebecca Sharon Cynthia Kathleen Amy Angela Shirley Brenda Pamela Nicole Samantha Katherine Christine Helen Debra Rachel Carolyn Janet Maria Catherine Heather Diane Ruth Julie Joyce Virginia Victoria Kelly Lauren Christina Joan Evelyn Judith Andrea Hannah Jacqueline Martha Gloria Teresa Ann Sara Madison Frances Kathryn Janice Jean Abigail Alice Julia Judy Sophie Grace Denise Amber Doris Marilyn Danielle Beverly Isabella Theresa Diana Natalie Brittany Charlotte Marie Kayla Alexis Lori`;

const SUFFIXES = [
  'iego',
  'owi',
  'iem',
  'ach',
  'ami',
  'ie',
  'em',
  'ą',
  'ę',
  'a',
  'e',
  'i',
  'o',
  'u',
  'y',
];

export function stem(word: string): string {
  const lower = word.toLowerCase();
  if (lower.length <= 4) return lower;
  for (const suffix of SUFFIXES) {
    if (lower.endsWith(suffix) && lower.length - suffix.length >= 3) {
      return lower.slice(0, -suffix.length);
    }
  }
  return lower;
}

function variantsOf(name: string): string[] {
  const lower = name.toLowerCase();
  const variants = [lower, stem(lower)];
  const contracted = lower.replace(/e([kłcr])$/, '$1');
  if (contracted !== lower) variants.push(contracted, stem(contracted));
  return variants;
}

const BASE_BY_FORM: Record<string, string> = {};
for (const name of `${MALE} ${FEMALE} ${ENGLISH}`.split(/\s+/)) {
  for (const form of variantsOf(name)) {
    BASE_BY_FORM[form] ??= name;
  }
}

export function baseFirstName(token: string): string | null {
  const lower = token.toLowerCase();
  return (
    BASE_BY_FORM[lower] ??
    BASE_BY_FORM[stem(lower)] ??
    BASE_BY_FORM[stem(lower).replace(/e([kłcr])$/, '$1')] ??
    null
  );
}
