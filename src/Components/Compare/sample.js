import { makeColumns, tableToSheet } from '../../utils/table'

const source = (fileName, names, rows) => ({
  fileName,
  sheets: [tableToSheet({ columns: makeColumns(names), rows }, 'Customers')],
  active: 0,
})

// The same customers a month later: other order, an id stored as text, two changed, one gone, two new
export const SAMPLE = {
  before: source('customers-january.xlsx', ['id', 'name', 'email', 'city', 'plan'], [
    [1, 'Amina Benali', 'amina@atlas.ma', 'Casablanca', 'Pro'],
    [2, 'Lucas Martin', 'lucas@lyon.fr', 'Lyon', 'Free'],
    [3, 'Sara El Idrissi', 'sara@rabat.ma', 'Rabat', 'Team'],
    [4, 'Omar Haddad', null, 'Tanger', 'Pro'],
    [5, 'Chloé Durand', 'chloe@nantes.fr', 'Nantes', 'Free'],
  ]),
  after: source('customers-february.xlsx', ['id', 'name', 'email', 'city', 'plan'], [
    [6, 'Youssef Amrani', 'youssef@agadir.ma', 'Agadir', 'Team'],
    ['1', 'Amina Benali', 'amina@atlas.ma', 'Casablanca', 'Pro'],
    [2, 'Lucas Martin', 'lucas@lyon.fr', 'Paris', 'Pro'],
    [3, 'Sara El Idrissi', 'sara@rabat.ma', 'Rabat', 'Team'],
    [4, 'Omar Haddad', 'omar@tanger.ma', 'Tanger', 'Pro'],
    [7, 'Inès Morel', 'ines@lille.fr', 'Lille', 'Free'],
  ]),
}
