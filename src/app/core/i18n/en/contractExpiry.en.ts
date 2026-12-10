import { TranslationFile } from '../i18n.types';

const contractExpiry: TranslationFile<'contractExpiry'> = {
  contractExpiry: {
    one: 'contract is about to expire',
    many: 'contracts are about to expire',
    hintTeam: 'Renew them before they end so customers keep running.',
    hintMine: 'Call the customers and renew before the contract ends.',
    view: 'View them',
    dismiss: 'Hide until tomorrow',
  },
};

export default contractExpiry;
