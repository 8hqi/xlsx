import { makeColumns, tableToSheet } from '../../utils/table'

const sheet = (name, headers, rows) => tableToSheet({ columns: makeColumns(headers), rows }, name)

// March has a renamed header (town), so the report has something to show
export const STACK_SAMPLE = [
  {
    fileName: 'sales-january.xlsx',
    sheets: [sheet('January', ['Date', 'Customer', 'City', 'Amount'], [
      ['2024-01-08', 'Amina Benali', 'Casablanca', 420],
      ['2024-01-15', 'Lucas Martin', 'Lyon', 185.5],
      ['2024-01-27', 'Sara El Idrissi', 'Rabat', 960],
    ])],
  },
  {
    fileName: 'sales-february.xlsx',
    sheets: [sheet('February', ['Date', 'Customer', 'AMOUNT', 'City'], [
      ['2024-02-02', 'Omar Haddad', 310, 'Tanger'],
      ['2024-02-19', 'Chloé Durand', 74.9, 'Nantes'],
    ])],
  },
  {
    fileName: 'sales-march.xlsx',
    sheets: [sheet('March', ['Date', 'Customer', 'Town', 'Amount'], [
      ['2024-03-04', 'Youssef Amrani', 'Agadir', 540],
      ['2024-03-11', 'Amina Benali', 'Casablanca', 128],
      ['2024-03-30', 'Lucas Martin', 'Lyon', 233],
    ])],
  },
]

// a customer without a match, a blank one and one present twice in the second sheet
export const MATCH_SAMPLE = {
  left: {
    fileName: 'orders.xlsx',
    active: 0,
    sheets: [sheet('Orders', ['Order', 'Customer ID', 'Total'], [
      [1001, 'C-01', 420],
      [1002, 'C-03', 185.5],
      [1003, 'C-02', 960],
      [1004, 'C-09', 310],
      [1005, 'C-01', 74.9],
      [1006, null, 540],
    ])],
  },
  right: {
    fileName: 'customers.xlsx',
    active: 0,
    sheets: [sheet('Customers', ['ID', 'Name', 'Email', 'City'], [
      ['C-01', 'Amina Benali', 'amina@atlas.example', 'Casablanca'],
      ['C-02', 'Lucas Martin', 'lucas@lyon.example', 'Lyon'],
      ['C-03', 'Sara El Idrissi', 'sara@rabat.example', 'Rabat'],
      ['C-03', 'Sara Idrissi', 'sara.old@rabat.example', 'Salé'],
      ['C-04', 'Omar Haddad', 'omar@tanger.example', 'Tanger'],
    ])],
  },
}
