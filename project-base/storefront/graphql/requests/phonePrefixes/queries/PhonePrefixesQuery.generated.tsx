// @ts-nocheck
import * as Types from '../../../types';

import gql from 'graphql-tag';
import * as Urql from 'urql';
export type Omit<T, K extends keyof T> = Pick<T, Exclude<keyof T, K>>;
export type TypePhonePrefixesQueryVariables = Types.Exact<{ [key: string]: never; }>;


export type TypePhonePrefixesQuery = { __typename?: 'Query', phonePrefixes: Array<{ __typename?: 'PhonePrefix', code: string, dialCode: string, countryName: string, flagEmoji: string }> };


export const PhonePrefixesQueryDocument = gql`
    query PhonePrefixesQuery {
  phonePrefixes {
    code
    dialCode
    countryName
    flagEmoji
  }
}
    `;

export function usePhonePrefixesQuery(options?: Omit<Urql.UseQueryArgs<TypePhonePrefixesQueryVariables>, 'query'>) {
  return Urql.useQuery<TypePhonePrefixesQuery, TypePhonePrefixesQueryVariables>({ query: PhonePrefixesQueryDocument, ...options });
};