from na_portal_backend import NaPortalBackend
import requests
import sys

def main():
    portal = NaPortalBackend(sys.argv[1], debug=False)
    try:
        portal.insert_entity(sys.argv[2], sys.argv[3])
    except requests.RequestException as error:
        print('Catalog entity creation failed: {}'.format(error), file=sys.stderr)
        return 1
    return 0

if __name__ == "__main__":
    sys.exit(main())
