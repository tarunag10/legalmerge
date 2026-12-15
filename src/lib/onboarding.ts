export type ChecklistItem = {
  id: 'template' | 'data' | 'review' | 'generate';
  title: string;
  detail: string;
  done: boolean;
};

export type ChecklistState = {
  hasTemplate: boolean;
  hasData: boolean;
  /** True after the preflight check has read the selected pair. */
  reviewed: boolean;
  hasDocs: boolean;
};

/** The first-run checklist. Each item shows the next concrete action. */
export function firstRunChecklist(state: ChecklistState): ChecklistItem[] {
  return [
    {
      id: 'template',
      title: 'Add a Word template',
      detail:
        'Use a .docx with placeholders such as {{ClientName}}. Choose Save template, then pick it in the list.',
      done: state.hasTemplate,
    },
    {
      id: 'data',
      title: 'Add your data',
      detail:
        'Use a .csv, .tsv or .xlsx file with the column names in the first row. Choose Save data, then pick it in the list.',
      done: state.hasData,
    },
    {
      id: 'review',
      title: 'Check the matches and preview',
      detail: 'The Review step shows the column for each placeholder and the first 20 rows.',
      done: state.reviewed,
    },
    {
      id: 'generate',
      title: 'Make the letters',
      detail: 'Choose Generate, then download one file, a ZIP, or the merge report.',
      done: state.hasDocs,
    },
  ];
}
