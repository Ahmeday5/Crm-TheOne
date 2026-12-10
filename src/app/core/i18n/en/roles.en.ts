import { TranslationFile } from '../i18n.types';

const roles: TranslationFile<'roles'> = {
  roles: {
    managerBadge: 'Manager',
    managerOf: '{{dept}} manager',
    teamScope: "You're seeing your whole team's data",
    forbidden: "You're not allowed to do that",
  },
};

export default roles;
